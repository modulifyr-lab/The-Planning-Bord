# User Guide - The Planning Bord

Welcome to **The Planning Bord**, your comprehensive ERP solution for managing inventory, projects, finance, and human resources.

## Table of Contents
1.  [Getting Started](#1-getting-started)
2.  [License System](#2-license-system)
3.  [Inventory & Supply Chain](#3-inventory--supply-chain)
4.  [Sales & CRM](#4-sales--crm)
5.  [Project Management](#5-project-management)
6.  [Human Resources](#6-human-resources)
7.  [Finance & Accounting](#7-finance--accounting)
8.  [System Administration](#8-system-administration)

---

## 1. Getting Started

### First Time Setup
On first launch, the application guides you through setup:

1.  **Role Selection** - Choose your role:
    - **Employee**: Join an existing company using an invite token
    - **CEO/Business Owner**: Set up a new company system
    - **Single User**: Solo user/freelancer mode

2.  **Database Configuration** - Choose your database:
    - **Embedded**: Bundled PostgreSQL (easiest for testing)
    - **Local Server**: Use system PostgreSQL installation
    - **Cloud Database**: Connect to remote PostgreSQL

3.  **Business Type** - Select your business model:
    - **Product-Based Only**: Physical inventory, sales, supply chain
    - **Service-Based Only**: Services, contracts, time tracking
    - **Both**: Full ERP with products and services

4.  **Business Size** - Determines feature availability:
    - **Single User**: Basic features, limited records
    - **Small Business (2-50)**: Team features, employee management
    - **Medium/Large**: Full enterprise features

5.  **Account Creation** - Create your admin account:
    - Enter company name
    - Set username and password
    - (Optional) Enter license key for Professional/Enterprise

### Dashboard
Upon logging in, you see the **Dashboard** (Enterprise tier only).
-   **Key Metrics:** View real-time stats like Total Products, Low Stock Alerts, and Pending Tasks.
-   **Notifications:** Check the bell icon for system alerts.
-   **Navigation:** Use the sidebar to access different modules based on your license tier.

### Login & Security
-   **First Login:** Use credentials created during setup.
-   **Password Reset:** Contact your admin if you lose access.
-   **Session:** JWT-based authentication with secure token storage.

---

## 2. License System

### License Tiers
The Planning Bord has three license tiers:

| Feature | Single | Professional | Enterprise |
|---------|--------|--------------|------------|
| Max Users | 1 | 100 | Unlimited |
| Max Employees | 0 | 100 | Unlimited |
| Max Products | 75 | 250 | Unlimited |
| Max Services | 10 | 50 | Unlimited |
| Max Tools | 0 | 50 | Unlimited |
| Max Clients | 5 | 75 | Unlimited |
| Max Projects | 2 | Unlimited | Unlimited |
| Employees Module | ❌ | ✅ | ✅ |
| Dashboard | ❌ | ❌ | ✅ |
| Audit Logs | ❌ | ❌ | ✅ |
| Export | ❌ | ❌ | ✅ |
| SMTP/Email | ❌ | ✅ | ✅ |
| Finance/Invoicing | ❌ | ✅ | ✅ |
| Support | ❌ | ✅ | ✅ |

### Test License Keys
- **0002** → Professional tier (100 users, 250 products, 75 clients, etc.)
- **0004** → Enterprise tier (unlimited everything, dashboard, audit logs)

### Upgrading
Contact your sales representative to upgrade your license. You'll receive a new license key to enter in **Settings > License**.

---

## 3. Inventory & Supply Chain

### Product Management
Navigate to **Inventory > Products**.
-   **Add Product:** Click "Add Product" to register new items. Define SKU, description, unit price, and reorder points.
-   **Stock Levels:** System tracks stock automatically. Items below reorder point are flagged as "Low Stock".
-   **Batch Tracking:** Monitor expiration dates and lot numbers for perishable goods.

### Tools Management
Navigate to **Tools** (Professional/Enterprise only).
-   Track company tools and equipment
-   Assign tools to employees
-   Track tool condition on assignment/return

### Bill of Materials (BOM)
For manufacturing workflows:
1.  Select a product
2.  Click **"Manage Recipe/BOM"**
3.  Add raw materials and quantities required
4.  System deducts materials automatically when finished goods are produced

### Velocity Reporting
Navigate to **Inventory > Velocity Report**.
-   **Analysis:** View sales velocity (items sold per day) and lead times
-   **Recommendations:** System suggests reorder quantities based on historical data

### Purchase Orders
Navigate to **Purchase Orders** (Product-based businesses).
-   **Create PO:** Select supplier and add items to order
-   **Receive Stock:** When goods arrive, open PO and click "Receive" to update inventory

### Suppliers
Navigate to **Suppliers** (Product-based businesses).
-   Manage supplier database
-   Track contact information and order history

---

## 4. Sales & CRM

### Client Management
Navigate to **Clients**.
-   Maintain customer database
-   View history of quotes, contracts, and invoices per client
-   Client limit depends on your license tier

### Quotes & Contracts
Navigate to **Quotes** or **Contracts** (Service-based businesses).
-   **Quotes:** Create professional price estimates, convert to Sales Orders with one click
-   **Contracts:** Manage long-term service agreements with start/end dates and billing terms

### Sales Orders
Navigate to **Sales Orders** (Product-based businesses).
1.  **Draft:** Create an order
2.  **Confirmed:** Lock the order and reserve stock
3.  **Invoiced:** Generate invoice for customer
4.  **Shipped:** Mark items dispatched to deduct from inventory

### Service Management
Navigate to **Services** (Service-based businesses).
-   Define service offerings with pricing
-   Service limit depends on your license tier

---

## 5. Project Management

### Projects
Navigate to **Projects**.
-   **Create Project:** Define scope, budget, and deadlines
-   **Status Tracking:** Planning, In Progress, Completed
-   Project limit depends on your license tier

### Project Timeline
Navigate to **Projects > Timeline**.
-   Visual Gantt-style timeline
-   Add phases and milestones
-   Track progress

### Resource Planning
Navigate to **Resource Planning** (Service-based businesses).
-   **Allocation:** Assign employees to project phases
-   **Conflict Detection:** System warns if employee is double-booked

### Time Tracking
Navigate to **Time Tracking**.
-   **Clock In/Out:** Employees track their work hours
-   **Status:**
    -   🟢 **On Time:** Normal hours
    -   🔴 **Late Arrival:** Clock-in after designated start time
    -   🟡 **Early Departure:** Clock-out before shift ends

### Project Profitability
Navigate to **Projects > Profitability**.
-   **Real-time Analysis:** Compare Estimated Budget vs Actual Costs
-   **Margins:** View profit margins based on billable hours and materials

---

## 6. Human Resources

### Employee Management
Navigate to **Employees** (Professional/Enterprise only).
-   **Records:** Store contact info, roles, and employment history
-   **Permissions:** Assign roles (CEO, Manager, Employee) to control access
-   Employee limit depends on your license tier

### Attendance
Navigate to **HR > Attendance**.
-   View attendance history
-   Track employee presence and punctuality

---

## 7. Finance & Accounting

### General Ledger (GL)
Navigate to **Finance > General Ledger** (Professional/Enterprise only).
-   **Chart of Accounts:** Manage assets, liabilities, equity, revenue, expenses
-   **Journal Entries:** View automated postings from Sales/Purchasing or create manual adjustments

### Invoicing
Navigate to **Finance > Invoices**.
-   **Create Invoice:** Generate invoices from sales orders
-   **Track Status:** View paid/unpaid/overdue invoices

### Accounts
Navigate to **Finance > Accounts**.
-   Manage chart of accounts
-   Track account balances

### Cash Flow
Navigate to **Finance > Overview**.
-   **Visual Reports:** Monthly income vs expense charts
-   **Financial Health:** Monitor business performance

---

## 8. System Administration

### Settings
Navigate to **Settings**.
-   **Business Configuration:** Update company details and business type
-   **License:** View and update license information
-   **Integrations:** Connect external services

### Integrations
Navigate to **Settings > Integrations**.
-   **Microsoft 365:** Connect Outlook for email notifications
-   **Slack:** Connect Slack channel for real-time alerts

### Audit Logs
Navigate to **Settings > Audit Logs** (Enterprise only).
-   **Traceability:** View history of all critical actions
-   **Filters:** Search by user, date, or action type
-   **Export:** Download audit logs for compliance

### Database Configuration
-   **Connection:** Configure local or cloud PostgreSQL database
-   **Backup:** Regularly back up database to prevent data loss

### Demo Data
Navigate to **Settings > Demo Data** to seed sample data for testing.

---

## Support
For technical support, please refer to the **Help** page within the application or contact your IT administrator.
