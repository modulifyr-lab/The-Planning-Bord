# Installation Guide - The Planning Bord

This guide covers system requirements, installation steps, and troubleshooting for **The Planning Bord** desktop application.

---

## 1. System Requirements

### Hardware
- **Processor:** Intel Core i5 / AMD Ryzen 5 or better
- **Memory (RAM):** 8 GB minimum (16 GB recommended)
- **Storage:** 500 MB free disk space + database storage
- **Display:** 1920x1080 resolution or higher recommended

### Software
- **Operating System:** Windows 10 or Windows 11 (64-bit)
- **Runtime:** Microsoft Edge WebView2 Runtime (pre-installed on Windows 11)
- **Database:** PostgreSQL 14+ (for production)

---

## 2. Installation Options

### Option A: Pre-built Installer

1. **Download** the latest `.exe` or `.msi` installer
2. **Run** the installer
3. **Follow** the setup wizard instructions
4. **Launch** from Desktop shortcut or Start Menu

### Option B: Build from Source

Prerequisites:
- **Node.js** (v18+)
- **Rust** (Latest Stable)
- **.NET 8.0 SDK**
- **PostgreSQL** (14+) - Optional for development

```powershell
# Clone and navigate to project
cd The-Planning-Bord

# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev
```

For production build:
```powershell
cd src-tauri
cargo tauri build
```

---

## 3. First Time Setup

On first launch, the application opens the **Setup Wizard**:

### Step 1: Role Selection
Choose your role:
- **Employee**: Join existing company with invite token
- **CEO/Business Owner**: Set up new company
- **Single User**: Solo freelancer mode

### Step 2: Database Configuration
Choose database type:
- **Embedded (Bundled)**: Easiest - uses built-in PostgreSQL
- **Local Server**: Uses system PostgreSQL installation
- **Cloud Database**: Connect to remote PostgreSQL

Connection string format:
```
postgres://username:password@host:port/database_name
```

### Step 3: Business Type
Select your business model:
- **Product-Based Only**: Inventory, sales, supply chain
- **Service-Based Only**: Services, contracts, time tracking
- **Both**: Full ERP

### Step 4: Business Size
Select size (determines license tier):
- **Single User**: Basic features, limited records
- **Small Business**: Team features
- **Medium/Large**: Enterprise features

### Step 5: Create Account
Create admin account:
- Company name
- Username and password
- **License Key** (optional for testing)

#### Test License Keys
- **0002** → Professional tier
- **0004** → Enterprise tier
- Leave empty → Single tier

---

## 4. Database Setup

### PostgreSQL Connection

Default credentials (for local setup):
- **Host:** localhost
- **Port:** 5432
- **User:** postgres
- **Password:** password
- **Database:** planningbord

### Custom Connection

Set `DATABASE_URL` environment variable:
```powershell
$env:DATABASE_URL="postgres://user:pass@host:5432/dbname"
```

### Embedded PostgreSQL

The app can bundle its own PostgreSQL instance:
- No manual database installation needed
- Simplifies first-time setup
- Good for testing and small deployments

---

## 5. Configuration Files

### Environment Variables
Create `.env` file in project root:
```
DATABASE_URL=postgres://postgres:password@localhost:5432/planningbord
SIMPLE_LICENSE_URL=https://simplelicense.app/api/public/
```

### Tauri Configuration
Located in `src-tauri/tauri.conf.json`:
- App name and version
- Window settings
- Build options

---

## 6. Features by License Tier

| Feature | Single | Professional | Enterprise |
|---------|--------|--------------|------------|
| Users | 1 | 100 | Unlimited |
| Employees | ❌ | 100 | Unlimited |
| Products | 75 | 250 | Unlimited |
| Services | 10 | 50 | Unlimited |
| Tools | ❌ | 50 | Unlimited |
| Clients | 5 | 75 | Unlimited |
| Projects | 2 | Unlimited | Unlimited |
| Dashboard | ❌ | ❌ | ✅ |
| Audit Logs | ❌ | ❌ | ✅ |
| Export | ❌ | ❌ | ✅ |
| SMTP/Email | ❌ | ✅ | ✅ |
| Finance | ❌ | ✅ | ✅ |

---

## 7. Building for Production

### Frontend Build
```powershell
# Install dependencies
npm install

# Publish Blazor
dotnet publish -c Release -o dist
```

### Backend Build
```powershell
cd src-tauri
cargo tauri build
```

### Output
- Windows installer: `src-tauri/target/release/bundle/nsis/`
- Portable exe: `src-tauri/target/release/The Planning Bord.exe`

---

## 8. Troubleshooting

### Application Fails to Start

**WebView2 Missing:**
- Download from: https://developer.microsoft.com/en-us/microsoft-edge/webview2/

**Database Connection Error:**
- Verify PostgreSQL is running
- Check connection string in logs
- Ensure database exists

### Port Already in Use (Development)
```powershell
# Find process using port
netstat -ano | findstr :1420

# Kill process
taskkill /PID <PID> /F
```

### Database Schema Errors
- Ensure migration scripts ran successfully
- Check application logs for details
- Try resetting database (Settings > Reset)

### Visual/UI Issues
- Restart application to refresh UI
- Update graphics drivers
- Try running as administrator

---

## 9. Upgrading

### License Upgrade
1. Contact sales for new license key
2. Go to **Settings > License**
3. Enter new license key
4. Features unlock immediately

### Software Update
1. Download new version
2. Run installer
3. Database migrations apply automatically

---

## 10. Uninstalling

1. Go to **Settings > Apps > Installed apps**
2. Search for **The Planning Bord**
3. Click **Uninstall**

**Note:** This does NOT remove your PostgreSQL database. To delete data:
```sql
DROP DATABASE planningbord;
```

---

## 11. Getting Help

- **Documentation**: See `docs/` folder
- **Developer Docs**: See `PROGRAMMING_DOCUMENTATION.ipynb`
- **Support**: Contact your IT administrator
