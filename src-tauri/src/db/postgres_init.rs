use tokio_postgres::{NoTls, Error};

pub async fn init_db(connection_string: &str) -> Result<(), Error> {
    tracing::info!("Initializing database schema...");
    ensure_database_exists(connection_string).await?;
    let (client, connection) = tokio_postgres::connect(connection_string, NoTls).await?;

    tokio::spawn(async move {
        if let Err(e) = connection.await {
            tracing::error!("connection error: {}", e);
        }
    });

    // --- Helper Functions ---
    client.execute(
        "CREATE OR REPLACE FUNCTION format_timestamp(ts TIMESTAMP) RETURNS TEXT AS $$
        BEGIN
            IF ts IS NULL THEN
                RETURN NULL;
            END IF;
            RETURN to_char(ts, 'YYYY-MM-DD\"T\"HH24:MI:SS');
        END;
        $$ LANGUAGE plpgsql;",
        &[],
    ).await?;

    // --- Types ---
    client.execute("DO $$ BEGIN
        CREATE TYPE item_type_enum AS ENUM ('goods', 'ingredients', 'assets');
    EXCEPTION
        WHEN duplicate_object THEN null;
    END $$;", &[]).await.ok();

    // --- 0. Core RBAC (Roles & Permissions) ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS roles (
            id SERIAL PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            description TEXT,
            is_custom BOOLEAN DEFAULT FALSE
        )",
        &[],
    ).await?;

    client.execute("INSERT INTO roles (name, description, is_custom) VALUES ('CEO', 'Chief Executive Officer', FALSE) ON CONFLICT (name) DO NOTHING", &[]).await?;
    client.execute("INSERT INTO roles (name, description, is_custom) VALUES ('Manager', 'Managerial Role', FALSE) ON CONFLICT (name) DO NOTHING", &[]).await?;
    client.execute("INSERT INTO roles (name, description, is_custom) VALUES ('HR', 'Human Resources', FALSE) ON CONFLICT (name) DO NOTHING", &[]).await?;
    client.execute("INSERT INTO roles (name, description, is_custom) VALUES ('Employee', 'Standard Employee', FALSE) ON CONFLICT (name) DO NOTHING", &[]).await?;
    client.execute("INSERT INTO roles (name, description, is_custom) VALUES ('Technical', 'System Admin / Technical Support', FALSE) ON CONFLICT (name) DO NOTHING", &[]).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS permissions (
            id SERIAL PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            description TEXT
        )",
        &[],
    ).await?;
    
    let permissions = vec![
        ("MANAGE_INVENTORY", "Can add/edit/delete products"),
        ("VIEW_INVENTORY", "Can view products"),
        ("MANAGE_EMPLOYEES", "Can add/edit/delete employees"),
        ("ASSIGN_TOOLS", "Can assign tools to employees"),
        ("MANAGE_COMPLAINTS", "Can view and resolve complaints"),
        ("MANAGE_SETTINGS", "Can change system settings"),
        ("MANAGE_ROLES", "Can create and modify roles"),
        ("MANAGE_TOOLS", "Can create, update, and delete tools"),
        ("MANAGE_PROJECTS", "Can create, update, and delete projects"),
        ("VIEW_BACKEND_ERRORS", "Can view detailed backend error notifications"),
    ];
    for (code, desc) in permissions {
        client.execute("INSERT INTO permissions (code, description) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING", &[&code, &desc]).await?;
    }

    client.execute(
        "CREATE TABLE IF NOT EXISTS role_permissions (
            role_id INTEGER REFERENCES roles(id),
            permission_id INTEGER REFERENCES permissions(id),
            PRIMARY KEY (role_id, permission_id)
        )",
        &[],
    ).await?;

    client.execute(
        "INSERT INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id
         FROM roles r, permissions p
         WHERE r.name IN ('Technical', 'CEO') AND p.code = 'VIEW_BACKEND_ERRORS'
         ON CONFLICT DO NOTHING",
        &[],
    ).await?;

    // --- 1. User Management ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE NOT NULL,
            full_name TEXT,
            hashed_password TEXT NOT NULL,
            role TEXT REFERENCES roles(name) DEFAULT 'Employee',
            is_active BOOLEAN DEFAULT TRUE,
            microsoft_id TEXT UNIQUE,
            microsoft_token TEXT,
            microsoft_token_expires TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_login TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            exp BIGINT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS user_invites (
            id SERIAL PRIMARY KEY,
            token TEXT UNIQUE NOT NULL,
            role TEXT NOT NULL,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            expiration TIMESTAMP,
            is_used BOOLEAN DEFAULT FALSE,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 2. Suppliers & Clients ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS suppliers (
            id SERIAL PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            email TEXT,
            order_email TEXT,
            phone TEXT,
            contact_person TEXT,
            address TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS clients (
            id SERIAL PRIMARY KEY,
            company_name TEXT NOT NULL,
            contact_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            phone TEXT,
            address TEXT,
            industry TEXT,
            status TEXT DEFAULT 'lead' CHECK (status IN ('lead', 'prospect', 'active', 'inactive')),
            payment_terms TEXT,
            credit_limit DOUBLE PRECISION,
            tax_id TEXT,
            notes TEXT,
            annual_contract_value DOUBLE PRECISION DEFAULT 0.0,
            primary_products_purchased TEXT,
            primary_product_ids INTEGER[],
            subscribed_service_ids INTEGER[],
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 3. Employees ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS employees (
            id SERIAL PRIMARY KEY,
            employee_id TEXT UNIQUE,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            full_name TEXT,
            email TEXT UNIQUE,
            phone TEXT,
            date_of_birth TIMESTAMP,
            role TEXT REFERENCES roles(name),
            department TEXT,
            position TEXT,
            manager_id INTEGER REFERENCES employees(id),
            hire_date TIMESTAMP,
            salary DOUBLE PRECISION,
            hourly_cost DOUBLE PRECISION DEFAULT 0.0,
            status TEXT DEFAULT 'active',
            address TEXT,
            emergency_contact_name TEXT,
            emergency_contact_phone TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 4. Products & Services ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS products (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            category TEXT DEFAULT 'other',
            sku TEXT UNIQUE,
            current_quantity INTEGER DEFAULT 0 NOT NULL,
            minimum_quantity INTEGER DEFAULT 0 NOT NULL,
            reorder_quantity INTEGER DEFAULT 0 NOT NULL,
            unit_price DOUBLE PRECISION DEFAULT 0.0,
            cost_price DOUBLE PRECISION DEFAULT 0.0,
            item_type item_type_enum DEFAULT 'goods',
            supplier_name TEXT,
            supplier_email TEXT,
            supplier_phone TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_restocked TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS services (
            id SERIAL PRIMARY KEY,
            service_code TEXT UNIQUE,
            name TEXT NOT NULL,
            description TEXT,
            category TEXT,
            unit_price DOUBLE PRECISION DEFAULT 0.0,
            flat_price DOUBLE PRECISION DEFAULT 0.0,
            billing_type TEXT DEFAULT 'hourly' CHECK (billing_type IN ('hourly', 'fixed', 'retainer', 'milestone')),
            estimated_hours DOUBLE PRECISION,
            typical_duration TEXT,
            duration_unit TEXT DEFAULT 'days' CHECK (duration_unit IN ('days', 'hours')),
            sla_terms TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 5. Project Management ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS projects (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            status TEXT DEFAULT 'planning',
            start_date TIMESTAMP,
            end_date TIMESTAMP,
            budget DOUBLE PRECISION,
            client_id INTEGER REFERENCES clients(id),
            manager_id INTEGER REFERENCES employees(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS project_phases (
            id SERIAL PRIMARY KEY,
            project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            description TEXT,
            start_date TIMESTAMP NOT NULL,
            end_date TIMESTAMP NOT NULL,
            status TEXT DEFAULT 'planned',
            color TEXT,
            sort_order INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS project_milestones (
            id SERIAL PRIMARY KEY,
            project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            description TEXT,
            date TIMESTAMP NOT NULL,
            status TEXT DEFAULT 'pending',
            is_critical BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS project_tasks (
            id SERIAL PRIMARY KEY,
            project_id INTEGER REFERENCES projects(id),
            name TEXT NOT NULL,
            description TEXT,
            status TEXT DEFAULT 'pending',
            assigned_to INTEGER REFERENCES employees(id),
            priority TEXT DEFAULT 'medium',
            start_date TIMESTAMP,
            due_date TIMESTAMP,
            parent_task_id INTEGER REFERENCES project_tasks(id),
            dependencies_json TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS project_assignments (
            id SERIAL PRIMARY KEY,
            project_id INTEGER REFERENCES projects(id),
            employee_id INTEGER REFERENCES employees(id),
            role TEXT,
            assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 6. Finance & ERP ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS gl_accounts (
            id SERIAL PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            account_type TEXT NOT NULL,
            balance DOUBLE PRECISION DEFAULT 0.0,
            currency TEXT DEFAULT 'USD',
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    let default_gl_accounts = vec![
        ("1000", "Bank", "Asset"),
        ("1100", "Accounts Receivable", "Asset"),
        ("1200", "Inventory", "Asset"),
        ("2000", "Accounts Payable", "Liability"),
        ("2100", "Sales Tax Payable", "Liability"),
        ("3000", "Owner's Equity", "Equity"),
        ("4000", "Sales Revenue", "Revenue"),
        ("4100", "Service Revenue", "Revenue"),
        ("5000", "Cost of Goods Sold", "Expense"),
        ("6000", "Rent Expense", "Expense"),
        ("6100", "Salaries Expense", "Expense"),
        ("6200", "Utilities Expense", "Expense"),
    ];
    for (code, name, acct_type) in default_gl_accounts {
        client.execute(
            "INSERT INTO gl_accounts (code, name, account_type) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING",
            &[&code, &name, &acct_type],
        ).await?;
    }

    client.execute(
        "CREATE TABLE IF NOT EXISTS gl_entries (
            id SERIAL PRIMARY KEY,
            transaction_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            description TEXT,
            reference_type TEXT, -- 'Invoice', 'Payment', 'Bill', 'Manual'
            reference_id INTEGER,
            posted_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS gl_entry_lines (
            id SERIAL PRIMARY KEY,
            entry_id INTEGER REFERENCES gl_entries(id) ON DELETE CASCADE,
            account_id INTEGER REFERENCES gl_accounts(id),
            debit DOUBLE PRECISION DEFAULT 0.0,
            credit DOUBLE PRECISION DEFAULT 0.0,
            description TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS invoices (
            id SERIAL PRIMARY KEY,
            client_id INTEGER REFERENCES clients(id),
            customer_name TEXT NOT NULL,
            customer_email TEXT,
            invoice_date TIMESTAMP NOT NULL,
            due_date TIMESTAMP,
            total_amount DOUBLE PRECISION NOT NULL,
            tax_rate DOUBLE PRECISION DEFAULT 0.0,
            tax_amount DOUBLE PRECISION DEFAULT 0.0,
            status TEXT DEFAULT 'draft',
            currency TEXT DEFAULT 'USD',
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS purchase_orders (
            id SERIAL PRIMARY KEY,
            supplier_id INTEGER REFERENCES suppliers(id),
            status TEXT DEFAULT 'Draft',
            order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            expected_delivery_date TIMESTAMP,
            total_amount DOUBLE PRECISION DEFAULT 0.0,
            notes TEXT,
            created_by_user_id INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS purchase_order_lines (
            id SERIAL PRIMARY KEY,
            po_id INTEGER REFERENCES purchase_orders(id) ON DELETE CASCADE,
            product_id INTEGER REFERENCES products(id),
            quantity_ordered DOUBLE PRECISION NOT NULL,
            quantity_received DOUBLE PRECISION DEFAULT 0.0,
            unit_price DOUBLE PRECISION DEFAULT 0.0,
            total_price DOUBLE PRECISION DEFAULT 0.0,
            notes TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS sales_orders (
            id SERIAL PRIMARY KEY,
            client_id INTEGER REFERENCES clients(id),
            project_id INTEGER REFERENCES projects(id),
            status TEXT DEFAULT 'Draft',
            order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            expected_shipment_date TIMESTAMP,
            total_amount DOUBLE PRECISION DEFAULT 0.0,
            notes TEXT,
            created_by_user_id INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS sales_order_lines (
            id SERIAL PRIMARY KEY,
            so_id INTEGER REFERENCES sales_orders(id) ON DELETE CASCADE,
            product_id INTEGER REFERENCES products(id),
            service_id INTEGER REFERENCES services(id),
            quantity DOUBLE PRECISION NOT NULL,
            unit_price DOUBLE PRECISION DEFAULT 0.0,
            total_price DOUBLE PRECISION DEFAULT 0.0,
            notes TEXT,
            CONSTRAINT chk_so_line_item_type CHECK (
                (product_id IS NOT NULL AND service_id IS NULL) OR
                (product_id IS NULL AND service_id IS NOT NULL)
            )
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS payments (
            id SERIAL PRIMARY KEY,
            date TIMESTAMP,
            amount DOUBLE PRECISION NOT NULL,
            payment_type TEXT DEFAULT 'expense',
            category TEXT,
            description TEXT,
            status TEXT DEFAULT 'pending',
            payment_method TEXT DEFAULT 'bank_transfer',
            payment_date TIMESTAMP,
            due_date TIMESTAMP,
            reference_number TEXT,
            employee_id INTEGER REFERENCES employees(id),
            project_id INTEGER REFERENCES projects(id),
            supplier_name TEXT,
            supplier_email TEXT,
            notes TEXT,
            attachments TEXT,
            invoice_id INTEGER REFERENCES invoices(id),
            sales_order_id INTEGER, -- Weak reference to sales_orders if not used
            purchase_order_id INTEGER REFERENCES purchase_orders(id),
            currency TEXT DEFAULT 'USD',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 7. Operational & Supply Chain ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS inventory_logs (
            id SERIAL PRIMARY KEY,
            product_id INTEGER REFERENCES products(id),
            user_id INTEGER REFERENCES users(id),
            change_type TEXT NOT NULL,
            quantity_changed INTEGER NOT NULL,
            previous_quantity INTEGER,
            new_quantity INTEGER,
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS sales (
            id SERIAL PRIMARY KEY,
            product_id INTEGER REFERENCES products(id),
            quantity INTEGER NOT NULL,
            total_price DOUBLE PRECISION NOT NULL,
            sale_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            notes TEXT,
            user_id INTEGER REFERENCES users(id)
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS tools (
            id SERIAL PRIMARY KEY,
            product_id INTEGER REFERENCES products(id),
            name TEXT NOT NULL,
            type_name TEXT NOT NULL,
            status TEXT DEFAULT 'available',
            assigned_to_employee_id INTEGER REFERENCES employees(id),
            purchase_date TIMESTAMP,
            purchase_price DOUBLE PRECISION,
            condition TEXT DEFAULT 'new',
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS tool_assignments (
            id SERIAL PRIMARY KEY,
            tool_id INTEGER REFERENCES tools(id),
            employee_id INTEGER REFERENCES employees(id),
            assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            returned_at TIMESTAMP,
            condition_on_assignment TEXT,
            condition_on_return TEXT,
            notes TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS bom_headers (
            id SERIAL PRIMARY KEY,
            product_id INTEGER REFERENCES products(id),
            name TEXT NOT NULL,
            description TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS bom_lines (
            id SERIAL PRIMARY KEY,
            bom_id INTEGER REFERENCES bom_headers(id) ON DELETE CASCADE,
            component_product_id INTEGER REFERENCES products(id),
            quantity DOUBLE PRECISION NOT NULL,
            unit TEXT,
            wastage_percentage DOUBLE PRECISION DEFAULT 0.0,
            notes TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS inventory_batches (
            id SERIAL PRIMARY KEY,
            product_id INTEGER REFERENCES products(id),
            supplier_id INTEGER REFERENCES suppliers(id),
            batch_number TEXT NOT NULL,
            quantity INTEGER DEFAULT 0,
            manufacturing_date TIMESTAMP,
            expiration_date TIMESTAMP,
            received_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            supplier_info TEXT,
            status TEXT DEFAULT 'active',
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS inventory_movements (
            id SERIAL PRIMARY KEY,
            product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
            batch_id INTEGER REFERENCES inventory_batches(id),
            movement_type TEXT NOT NULL,
            quantity DOUBLE PRECISION NOT NULL,
            reference_type TEXT,
            reference_id TEXT,
            performed_by_user_id INTEGER,
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS supplier_orders (
            id SERIAL PRIMARY KEY,
            supplier_id INTEGER REFERENCES suppliers(id),
            created_by_user_id INTEGER REFERENCES users(id),
            order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'pending',
            total_amount DOUBLE PRECISION DEFAULT 0.0,
            notes TEXT,
            items_json TEXT, 
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 8. HR & Attendance ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS attendance (
            id SERIAL PRIMARY KEY,
            employee_id INTEGER REFERENCES employees(id),
            check_in TIMESTAMP NOT NULL,
            check_out TIMESTAMP,
            status TEXT,
            notes TEXT,
            location TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS leave_requests (
            id SERIAL PRIMARY KEY,
            employee_id INTEGER REFERENCES employees(id),
            leave_type TEXT NOT NULL,
            start_date TIMESTAMP NOT NULL,
            end_date TIMESTAMP NOT NULL,
            status TEXT DEFAULT 'pending',
            reason TEXT,
            manager_notes TEXT,
            approved_by_user_id INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS expenses (
            id SERIAL PRIMARY KEY,
            employee_id INTEGER REFERENCES employees(id),
            description TEXT NOT NULL,
            amount DOUBLE PRECISION NOT NULL,
            currency TEXT DEFAULT 'USD',
            category TEXT NOT NULL,
            date TIMESTAMP NOT NULL,
            status TEXT DEFAULT 'pending',
            receipt_path TEXT,
            approved_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS complaints (
            id SERIAL PRIMARY KEY,
            title TEXT DEFAULT 'Complaint',
            description TEXT NOT NULL,
            submitted_by_employee_id INTEGER REFERENCES employees(id),
            status TEXT DEFAULT 'open',
            submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            resolved_at TIMESTAMP,
            resolution TEXT,
            resolved_by_user_id INTEGER REFERENCES users(id),
            admin_notes TEXT,
            is_anonymous BOOLEAN DEFAULT FALSE
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS tasks (
            id SERIAL PRIMARY KEY,
            employee_id INTEGER REFERENCES employees(id),
            title TEXT NOT NULL,
            description TEXT,
            due_date TIMESTAMP,
            status TEXT DEFAULT 'pending',
            priority TEXT DEFAULT 'medium',
            assigned_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_date TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS time_entries (
            id SERIAL PRIMARY KEY,
            employee_id INTEGER REFERENCES employees(id),
            client_id INTEGER REFERENCES clients(id),
            project_id INTEGER REFERENCES projects(id),
            service_id INTEGER REFERENCES services(id),
            product_id INTEGER REFERENCES products(id),
            description TEXT NOT NULL,
            start_time TIMESTAMP NOT NULL,
            end_time TIMESTAMP,
            duration_hours DOUBLE PRECISION,
            is_billable BOOLEAN DEFAULT TRUE,
            hourly_rate DOUBLE PRECISION,
            status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'invoiced', 'paid')),
            billable_amount DOUBLE PRECISION,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 9. CRM & Sales (Contracts & Quotes) ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS service_contracts (
            id SERIAL PRIMARY KEY,
            client_id INTEGER REFERENCES clients(id),
            contract_number TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL,
            contract_type TEXT NOT NULL CHECK (contract_type IN ('retainer', 'project', 'recurring', 'milestone')),
            start_date DATE NOT NULL,
            end_date DATE,
            total_value DOUBLE PRECISION,
            billing_frequency TEXT CHECK (billing_frequency IN ('weekly', 'monthly', 'quarterly', 'annually', 'milestone')),
            status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed', 'cancelled', 'expired')),
            terms TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS quotes (
            id SERIAL PRIMARY KEY,
            client_id INTEGER REFERENCES clients(id),
            quote_number TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL,
            subtotal DOUBLE PRECISION,
            tax_amount DOUBLE PRECISION,
            total_amount DOUBLE PRECISION,
            valid_until DATE NOT NULL,
            status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'rejected', 'expired')),
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS quote_items (
            id SERIAL PRIMARY KEY,
            quote_id INTEGER REFERENCES quotes(id) ON DELETE CASCADE,
            service_id INTEGER REFERENCES services(id),
            description TEXT,
            quantity DOUBLE PRECISION,
            unit_price DOUBLE PRECISION,
            total_price DOUBLE PRECISION,
            sort_order INTEGER
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS assets (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            location TEXT,
            purchase_date TIMESTAMP,
            purchase_cost DOUBLE PRECISION DEFAULT 0.0,
            useful_life_months INTEGER DEFAULT 36,
            depreciation_method TEXT DEFAULT 'straight_line',
            serial_number TEXT,
            notes TEXT,
            tool_id INTEGER REFERENCES tools(id),
            product_id INTEGER REFERENCES products(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- 10. System Configuration & Automation ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS setup_config (
            id SERIAL PRIMARY KEY,
            company_name TEXT,
            company_email TEXT,
            license_key TEXT UNIQUE,
            license_tier TEXT DEFAULT 'single',
            license_activation_id TEXT,
            license_expires_at TIMESTAMP,
            license_activated_at TIMESTAMP,
            setup_completed BOOLEAN DEFAULT FALSE,
            setup_completed_at TIMESTAMP,
            admin_user_id INTEGER REFERENCES users(id)
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS business_configurations (
            id SERIAL PRIMARY KEY,
            business_type TEXT NOT NULL CHECK (business_type IN ('product-only', 'service-only', 'both')),
            company_name TEXT,
            industry TEXT,
            tax_rate DOUBLE PRECISION DEFAULT 0.0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_by_user_id INTEGER REFERENCES users(id),
            is_active BOOLEAN DEFAULT TRUE
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS system_settings (
            id SERIAL PRIMARY KEY,
            smtp_config_json TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_by_user_id INTEGER REFERENCES users(id)
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS dashboard_configs (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            name TEXT NOT NULL,
            layout_json TEXT,
            is_default BOOLEAN DEFAULT FALSE
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS feature_toggles (
            key TEXT PRIMARY KEY,
            is_enabled BOOLEAN DEFAULT FALSE
        )",
        &[],
    ).await?;
    
    let toggles = vec![
        ("inventory_module", true),
        ("employee_module", true),
        ("finance_module", true),
        ("tools_module", true),
        ("projects_module", true),
        ("complaints_module", true),
        ("attendance_module", true),
    ];
    for (key, enabled) in toggles {
        client.execute("INSERT INTO feature_toggles (key, is_enabled) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING", &[&key, &enabled]).await?;
    }

    client.execute(
        "CREATE TABLE IF NOT EXISTS integrations (
            id SERIAL PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            user_id INTEGER REFERENCES users(id),
            is_connected BOOLEAN DEFAULT FALSE,
            api_key TEXT,
            config_json TEXT,
            connected_at TIMESTAMP
        )",
        &[],
    ).await?;
    
    let integrations = vec![
        ("QuickBooks", false),
        ("Xero", false),
        ("Slack", false),
        ("Microsoft Teams", false),
        ("Google Calendar", false),
        ("Outlook Calendar", false),
        ("SurveyMonkey", false),
        ("Typeform", false),
    ];
    for (name, connected) in integrations {
        client.execute("INSERT INTO integrations (name, is_connected) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING", &[&name, &connected]).await?;
    }

    // --- 11. Workflow & Approvals ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS workflows (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            entity_type TEXT NOT NULL DEFAULT 'Global',
            is_active BOOLEAN DEFAULT TRUE,
            created_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS workflow_triggers (
            id SERIAL PRIMARY KEY,
            workflow_id INTEGER REFERENCES workflows(id) ON DELETE CASCADE,
            trigger_type TEXT NOT NULL,
            event_type TEXT,
            schedule_cron TEXT,
            conditions TEXT,
            is_active BOOLEAN DEFAULT TRUE
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS workflow_actions (
            id SERIAL PRIMARY KEY,
            workflow_id INTEGER REFERENCES workflows(id) ON DELETE CASCADE,
            action_order INTEGER NOT NULL,
            action_type TEXT NOT NULL,
            config_json TEXT NOT NULL,
            retry_count INTEGER DEFAULT 0,
            timeout_seconds INTEGER DEFAULT 3600
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS workflow_executions (
            id SERIAL PRIMARY KEY,
            workflow_id INTEGER REFERENCES workflows(id) ON DELETE SET NULL,
            trigger_type TEXT NOT NULL,
            entity_id INTEGER,
            status TEXT NOT NULL,
            started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP,
            error_message TEXT,
            execution_log TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS approval_chains (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            entity_type TEXT NOT NULL DEFAULT 'Global',
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS approval_steps (
            id SERIAL PRIMARY KEY,
            chain_id INTEGER REFERENCES approval_chains(id) ON DELETE CASCADE,
            step_order INTEGER NOT NULL,
            name TEXT NOT NULL DEFAULT 'Step',
            approver_role TEXT NOT NULL,
            approver_user_id INTEGER REFERENCES users(id),
            condition_json TEXT,
            timeout_hours INTEGER DEFAULT 24
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS approval_requests (
            id SERIAL PRIMARY KEY,
            chain_id INTEGER REFERENCES approval_chains(id),
            entity_type TEXT NOT NULL,
            entity_id INTEGER NOT NULL,
            current_step INTEGER NOT NULL,
            status TEXT NOT NULL,
            requested_by INTEGER REFERENCES users(id),
            requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP,
            notes TEXT
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS approval_actions (
            id SERIAL PRIMARY KEY,
            request_id INTEGER REFERENCES approval_requests(id) ON DELETE CASCADE,
            step_id INTEGER,
            approver_id INTEGER REFERENCES users(id),
            action TEXT NOT NULL,
            comments TEXT,
            acted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS scheduled_tasks (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            task_type TEXT NOT NULL DEFAULT 'System',
            cron_expression TEXT NOT NULL DEFAULT '0 0 * * *',
            config_json TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            last_run TIMESTAMP,
            next_run TIMESTAMP,
            timezone TEXT DEFAULT 'UTC',
            created_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS scheduled_task_logs (
            id SERIAL PRIMARY KEY,
            task_id INTEGER REFERENCES scheduled_tasks(id) ON DELETE CASCADE,
            status TEXT NOT NULL,
            started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP,
            output TEXT,
            error_message TEXT
        )",
        &[],
    ).await?;

    // --- 12. Notifications & Logs ---
    client.execute(
        "CREATE TABLE IF NOT EXISTS audit_logs (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            action TEXT NOT NULL,
            category TEXT,
            entity TEXT,
            entity_id INTEGER,
            details TEXT,
            ip_address TEXT,
            user_agent TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS activity_feed (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            user_name TEXT,
            action TEXT,
            entity_type TEXT,
            entity_id INTEGER,
            entity_name TEXT,
            details TEXT,
            ip_address TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS notification_templates (
            id SERIAL PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            template_type TEXT,
            subject TEXT,
            body_template TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS notifications (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            type_name TEXT NOT NULL,
            is_read BOOLEAN DEFAULT FALSE,
            link TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS notification_preferences (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id),
            notify_email BOOLEAN DEFAULT TRUE,
            notify_sms BOOLEAN DEFAULT FALSE,
            notify_push BOOLEAN DEFAULT TRUE,
            notify_in_app BOOLEAN DEFAULT TRUE,
            email_digest BOOLEAN DEFAULT FALSE
        )",
        &[],
    ).await?;

    client.execute(
        "CREATE TABLE IF NOT EXISTS internal_messages (
            id SERIAL PRIMARY KEY,
            sender_id INTEGER REFERENCES users(id),
            recipient_id INTEGER REFERENCES users(id),
            subject TEXT,
            body TEXT,
            is_read BOOLEAN DEFAULT FALSE,
            read_at TIMESTAMP,
            sender_deleted BOOLEAN DEFAULT FALSE,
            recipient_deleted BOOLEAN DEFAULT FALSE,
            sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )",
        &[],
    ).await?;

    // --- Indexes for Performance ---
    let indexes = vec![
        "CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_date ON inventory_movements(product_id, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_sales_orders_client ON sales_orders(client_id)",
        "CREATE INDEX IF NOT EXISTS idx_sales_orders_status ON sales_orders(status)",
        "CREATE INDEX IF NOT EXISTS idx_gl_entries_date ON gl_entries(transaction_date)",
        "CREATE INDEX IF NOT EXISTS idx_gl_entry_lines_account ON gl_entry_lines(account_id)",
        "CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders(supplier_id)",
        "CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status)",
        "CREATE INDEX IF NOT EXISTS idx_products_name_sku ON products(name, sku)",
        "CREATE INDEX IF NOT EXISTS idx_products_category ON products(category)",
        "CREATE INDEX IF NOT EXISTS idx_employees_email ON employees(email)",
        "CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status)",
        "CREATE INDEX IF NOT EXISTS idx_payments_type_status ON payments(payment_type, status)",
        "CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date)",
        "CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)",
        "CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_attendance_employee ON attendance(employee_id, check_in)",
        "CREATE INDEX IF NOT EXISTS idx_inventory_logs_product ON inventory_logs(product_id, created_at)",
    ];
    for idx in indexes {
        client.execute(idx, &[]).await?;
    }

    Ok(())
}

async fn ensure_database_exists(connection_string: &str) -> Result<(), Error> {
    if let Some(last_slash_idx) = connection_string.rfind('/') {
        let base_url = &connection_string[..last_slash_idx];
        let db_name = &connection_string[last_slash_idx + 1..];

        let (db_name_clean, params) = if let Some(q_idx) = db_name.find('?') {
             (&db_name[..q_idx], &db_name[q_idx..])
        } else {
             (db_name, "")
        };

        if db_name_clean == "postgres" {
            return Ok(());
        }

        let postgres_conn_str = format!("{}/postgres{}", base_url, params);
        let (client, connection) = tokio_postgres::connect(&postgres_conn_str, NoTls).await?;
        
        tokio::spawn(async move {
            if let Err(e) = connection.await {
                tracing::error!("maintenance connection error: {}", e);
            }
        });
        
        let rows = client.query("SELECT 1 FROM pg_database WHERE datname = $1", &[&db_name_clean]).await?;
        if rows.is_empty() {
            tracing::debug!("Database '{}' does not exist. Creating...", db_name_clean);
            client.execute(&format!("CREATE DATABASE \"{}\"", db_name_clean), &[]).await?;
        }
    }
    Ok(())
}
