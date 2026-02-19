# The Planning Bord

The Planning Bord is a comprehensive, enterprise-grade ERP (Enterprise Resource Planning) desktop application designed for modern businesses. Built with a **Hybrid Desktop Architecture**, it combines the performance and security of **Rust (Tauri)** with the rich, interactive UI of **Blazor WebAssembly (C#)**.

## Key Features

### Inventory & Supply Chain
- **Advanced Inventory Control:** Real-time stock tracking with batch management
- **Bill of Materials (BOM):** Define complex product structures for manufacturing
- **Velocity Reporting:** Intelligent reorder recommendations
- **Purchase Orders:** Streamlined procurement process
- **Tools Management:** Track company equipment and assignments

### Human Resources
- **Employee Management:** Comprehensive staff records and RBAC
- **Time Tracking:** Clock-in/out with late/early detection
- **Attendance Records:** Detailed history of work hours

### Project Management & Services
- **Project Planning:** Timeline visualization and task management
- **Resource Planning:** Allocate staff and tools to projects
- **Project Profitability:** Real-time financial analysis
- **Service Management:** Track service offerings

### Finance & Sales
- **General Ledger:** Double-entry bookkeeping
- **Sales Orders:** Quote to delivery workflow
- **Invoicing:** Automated invoice generation
- **Financial Reporting:** Cash flow and profitability analysis

### CRM & Client Relations
- **Client Management:** Centralized customer database
- **Quotes & Contracts:** Generate quotes and manage contracts
- **Supplier Management:** Vendor database and purchase orders

### License System
Three tiers to match your business needs:
- **Single:** For solo users (1 user, 75 products, 5 clients)
- **Professional:** For growing teams (100 users, 250 products, email support)
- **Enterprise:** For large organizations (unlimited users, dashboard, audit logs)

## Tech Stack

| Component | Technology |
|:----------|:-----------|
| Frontend | Blazor WebAssembly (.NET 8) |
| Styling | Tailwind CSS |
| Backend | Rust (Tauri v2) |
| Database | PostgreSQL |
| Auth | JWT + Sessions |

## Prerequisites

- **Node.js** (v18+)
- **Rust** (Latest Stable)
- **.NET 8.0 SDK**
- **PostgreSQL** (v14+)
- **VS Code** or **Visual Studio 2022**

## Quick Start

### 1. Clone and Install
```bash
git clone <repository-url>
cd The-Planning-Bord
npm install
```

### 2. Run Development
```bash
npm run tauri dev
```

### 3. First Setup
1. Choose your role (CEO/Employee/Single User)
2. Configure database (Embedded/Local/Cloud)
3. Select business type (Products/Services/Both)
4. Create admin account
5. (Optional) Enter license key

### Test License Keys
- Use your own license server or the hosted service at `https://simplelicense.app`
- During setup, enter your license key or skip for single-user mode

### 4. Build Production
```bash
npm run tauri build
```

## Testing

### Rust Tests
```bash
cd src-tauri
cargo test
```

### Blazor Tests
```bash
cd src
dotnet test
```

## Documentation

- **Online Documentation**: [theplanningbord-doc-site.vercel.app](https://theplanningbord-doc-site.vercel.app)
- **User Guide**: `docs/USER_GUIDE.md`
- **Technical Stack**: `docs/TECHNICAL_STACK.md`
- **Installation**: `docs/INSTALL.md`

## Support

For support inquiries: **support@theplanningbord.com**

## License

This software is proprietary. See the [LICENSE](LICENSE) file for details.

---
© 2024 The Planning Bord. All Rights Reserved.
