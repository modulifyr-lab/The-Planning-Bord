## 1. Current Architecture Summary (what we’re building on)

**Key pieces in the existing app**

- **Authentication & sessions**
  - Rust models: [models.rs User/LoginResponse](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src-tauri/src/models.rs#L1-L24)
  - Sessions stored in DB and in-memory:
    - `check_auth(state, token, allowed_roles)` in [lib.rs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src-tauri/src/lib.rs#L252-L273) validates session and role.
  - Blazor side:
    - `UserService` obtains session token via Tauri & stores in local storage.
    - `CustomAuthenticationStateProvider` maps user/permissions into `Claims`.

- **Tenancy / workspace concept**
  - `setup_config` table in Postgres ([postgres_init.rs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src-tauri/src/db/postgres_init.rs#L303-L313)):
    - `company_name`, `company_email`, `license_key`, `setup_completed`, `admin_user_id`.
  - `complete_setup` in [postgres.rs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src-tauri/src/db/postgres.rs#L2112-L2122) seeds `setup_config` with `license_key = 'FREE-LICENSE-KEY'`.
  - Effectively a **single-tenant workspace** per database.

- **RBAC + feature toggles**
  - Tables `roles`, `permissions`, `role_permissions`.
  - `FeatureToggle` table and Tauri commands:
    - DB access in [postgres.rs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src-tauri/src/db/postgres.rs#L2026-L2046).
    - Commands `get_feature_toggles` / `set_feature_toggle` in [lib.rs](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src-tauri/src/lib.rs#L917-L936).
  - Blazor UI for toggles under **Settings → Feature Toggles** in [Settings.razor](file:///d:/Projects/The%20planning%20bord%20collection/The-Planning-Bord/src/Pages/Settings.razor#L285-L300).

- **Business domain**
  - Full ERP: inventory, finance, HR, projects, tasks, CRM clients, etc., backed by Postgres migrations in `src-tauri/migrations/postgres`.
  - No SaaS billing or subscription system yet; “payments” in `Finance` are operational (AP/AR), not SaaS billing.

This gives us:

- A clear **workspace** entity (`setup_config`) where licensing naturally lives.
- Strong **auth and roles**, suitable for restricting license and tier management to `CEO` / `Finance` roles.
- A functional **feature toggle** mechanism we can extend or layer with licensing rules.

---

## 2. 🏷️ Licensing & Tier Architecture (One-Time Purchase Model)

## 1️⃣ Tier Selection During Setup

During initial business profile setup, the user must select one of the following:

### • Single User (Free Tier)

* Designed strictly for **1 person only**
* No license key required
* Setup proceeds immediately

### • Professional (2–100 Users)

* Requires valid **Professional License Key**
* A license validation modal must appear
* Setup proceeds only after successful key verification
* Maximum total users allowed: **100 (including owner/admin)**

### • Enterprise (100+ Users)

* Requires valid **Enterprise License Key**
* Setup proceeds only after Enterprise-level key verification
* User capacity: **Unlimited**

---

# 👥 User & Employee System Rules

## Single User

* Employee system must be completely hidden (not disabled — fully removed from UI)
* No:
  * Employee page
  * Attendance
  * Complaints
  * Reports
  * Resource planning
  * Time tracking
  * Contracts
  * Quotes
  * Integrations
* Tools page hidden
* Dashboard hidden
* SMTP Email Configuration hidden
* Audit logs hidden
* Export functionality disabled globally
* No official support included

---

## Professional (2–100 Users)

* Strict hard cap at **100 total users**
* System must prevent:
  * Adding users beyond 100
  * Inviting users beyond 100
* Clients limited to **75**
* Tools limited to **50**
* Inventory limits:
  * 250 Items
  * 50 Services
* Cannot export system data
* Project profitability page removed
* Dashboard hidden
* Audit logs hidden
* Support:
  * 1 year included
  * After 1 year → optional paid monthly support

All core business modules remain available (except removed ones listed above).

---

## Enterprise (100+ Users)

* Unlimited users
* Unlimited inventory
* Unlimited services
* Unlimited tools
* Unlimited clients
* All modules available
* Export functionality enabled
* Dashboard enabled
* Audit logs enabled
* SMTP enabled
* Lifetime support included
* No feature restrictions

---

# 📦 Inventory Limits by Tier

| Tier         | Items     | Services  |
| ------------ | --------- | --------- |
| Single User  | 75        | 10        |
| Professional | 250       | 50        |
| Enterprise   | Unlimited | Unlimited |

### Enforcement Rules

* “Add Item” and “Add Service” buttons become disabled when limit is reached
* If user deletes an item/service → slot becomes available again
* Limits must be enforced at backend level (not just frontend)

---

# 📁 Clients & Projects

| Tier         | Clients   | Projects  |
| ------------ | --------- | --------- |
| Single User  | 5         | 2         |
| Professional | 75        | Unlimited |
| Enterprise   | Unlimited | Unlimited |

---

# 💰 Finance Module Restrictions

## Single User:

Remove:

* Finance Overview
* Chart of Accounts
* Journal Entries
* Task Page

## Professional:

* Full finance access
* Remove Project Profitability

## Enterprise:

* Full finance access

---

# 🛠 Tools Page

| Tier         | Availability |
| ------------ | ------------ |
| Single User  | Hidden       |
| Professional | Max 50 tools |
| Enterprise   | Unlimited    |

---

# 📊 Dashboard

| Tier         | Dashboard |
| ------------ | --------- |
| Single User  | Hidden    |
| Professional | Hidden    |
| Enterprise   | Visible   |

---

# 🔐 Export Permissions

| Tier         | Export Data |
| ------------ | ----------- |
| Single User  | ❌ Disabled  |
| Professional | ❌ Disabled  |
| Enterprise   | ✅ Enabled   |

---

# 🔎 License Monitoring & Enforcement (Critical)

The system must:

1. Validate license keys server-side
2. Periodically revalidate licenses
3. Monitor:
   * User count
   * Inventory count
   * Client count
   * Tool count
4. Prevent UI access AND backend creation beyond limits
5. Downgrade access gracefully if license expires (Professional support expiry only affects support, not software access)

---

# 💳 Business Model (One-Time Purchase Strategy)

| Tier         | Software Payment  | Support Model                          |
| ------------ | ----------------- | -------------------------------------- |
| Single User  | Free              | No official support                    |
| Professional | One-time purchase | 1 year included, then optional monthly |
| Enterprise   | One-time purchase | Lifetime support included              |

---

# 🔧 Recommended Additional Improvements (Strategic Enhancements)

To make this commercially strong:

### 1. Add Feature Flags System

Use backend-controlled feature flags:

```
tier_features = {
   "single": {...},
   "professional": {...},
   "enterprise": {...}
}
```

Avoid hardcoding restrictions.

---

### 2. Add Upgrade Prompts

When a limit is reached:

* Show upgrade modal
* Show comparison table
* Offer direct license upgrade input

---

### 3. Add Grace Buffer (Optional Smart Business Strategy)

Example:

* Professional allows 102 users temporarily
* Warn user before hard lock
* Avoid immediate business disruption

---

### 4. Add White-Label Option (Enterprise Exclusive)

* Remove your branding
* Custom logo
* Custom domain support

---

### 5. Add Backup & Recovery

* Single: Manual export backup (limited format)
* Professional: Scheduled backup
* Enterprise: Cloud sync + auto restore

---

# 🧠 Architecture Recommendation (For Your System)

Enforce limits at:

1. UI level (visibility)
2. API level (validation)
3. Database level (constraint checks)
4. License middleware layer

---

## 💰 Recommended One‑Time Price Tag

### Professional Tier (2–100 users)

**$1,495** – includes 1 year of support and updates  
*Why this price?*  
- Comparable to self‑hosted ERPs like **Odoo Community** (free) but with professional support and limits tailored to small‑to‑medium businesses.  
- The 75‑client, 250‑item, 50‑tool caps create clear value steps; $1.5k is an accessible entry point for companies serious about digital transformation.  
- Leaves room to upsell to Enterprise as they grow.

### Enterprise Tier (100+ users, unlimited features)

**$4,995** – includes lifetime support and updates  
*Why this price?*  
- Unlimited users, inventory, and all modules make it suitable for mid‑sized to large organizations.  
- Lifetime support justifies a higher upfront cost and reduces long‑term friction.  
- Still far below traditional on‑premise ERPs (e.g., SAP Business One starts at ~$3k per user + maintenance).

### Optional Add‑ons (for extra revenue)

- **White‑label / custom branding** – $1,000 one‑time (Enterprise only) or $200/year  
- **Premium backup & recovery** (cloud sync, auto‑restore) – $500 one‑time or $99/year  
- **Additional support after year 1** – $299/year (Professional) or $599/year (Enterprise, if they prefer annual support instead of lifetime) 

> **Why not a subscription‑only model?**  
> Your one‑time approach appeals to businesses that prefer ownership and lower long‑term costs. Pairing it with optional paid support creates recurring revenue without alienating budget‑conscious buyers.

---

## 🚀 Strategic Improvements Beyond Your Current Plan

Your document already lists excellent enhancements. Here are additional ideas to maximise commercial success:

### 1. **Online License Activation & Phone‑Home Validation**

- Implement a central license server to validate keys at setup and periodically (e.g., weekly).  
- This prevents key sharing and allows you to remotely revoke licenses if abuse is detected.  
- Combine with offline fallback (e.g., manual activation file) for air‑gapped environments.

### 2. **Flexible Payment Options**

- Offer a **payment plan** (e.g., 4 quarterly instalments) through a third‑party financing partner.  
- Provide a **monthly subscription** alternative for those who prefer OpEx over CapEx. This can mirror your one‑time tiers (e.g., Professional $49/mo, Enterprise $199/mo) and includes support.

### 3. **Upsell Paths & Automated Upgrade Flows**

- When a user hits a limit (e.g., 100 users in Professional), show a **one‑click upgrade** modal that accepts a new Enterprise license key.  
- Use **grace buffers** (as you suggested) to avoid immediate disruption – e.g., allow 5% overage for 30 days while prompting upgrade.

### 4. **Marketplace for Extensions**

- Create a simple marketplace where third‑party developers (or you) can sell additional modules (e.g., advanced manufacturing, e‑commerce integration).  
- Extensions could be one‑time or subscription, creating an ecosystem around your core ERP.

### 5. **Partner / Reseller Program**

- Offer a 20‑30% commission to consultants and integrators who resell licenses.  
- Provide them with demo instances, co‑marketing materials, and training.

### 6. **Time‑Limited “Lifetime” Offers**

- For a launch period, offer the Enterprise tier at a discount (e.g., $3,995) with a clear “lifetime price guarantee” – this creates urgency and early adopter buzz.

### 7. **Enhanced Security & Compliance Reports**

- For Enterprise, include regular security audits, SOC2‑type reports, or GDPR compliance tooling. This adds tangible value for larger clients.

### 8. **Community Edition with Upgrade Path**

- Your **Single User (Free)** tier is perfect for this. Promote it aggressively to get users into the ecosystem. Then use in‑app nudges (feature‑locked menus, upgrade banners) to convert them to paid tiers.

### 9. **Usage Analytics (Opt‑in)**

- With user consent, collect anonymised feature usage data to understand which modules are most valuable. Use this to refine pricing and develop high‑demand features first.

### 10. **White‑Glove Onboarding Services**

- Offer paid onboarding packages (e.g., data migration, custom training) as a high‑margin service. Enterprise clients often need this and are willing to pay $1,000–$5,000.

---

## 🔧 Implementation Quick‑Wins

- **Extend your existing feature toggle system** to include tier limits (as you already planned).  
- **Add a `licenses` table** storing `license_key`, `tier`, `expiry_date` (for support), `max_users`, `max_items`, etc.  
- **Create a middleware layer** that checks every `create`/`update` operation against these limits.  
- **Build an admin panel** to generate and manage license keys, view active installations, and handle support renewals.
