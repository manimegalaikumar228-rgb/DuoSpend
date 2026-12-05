# Product Requirements & Technical Specification: Couple Finance Tracker

## 1. Product Overview & Core Architecture
A modern, minimalist personal and couples finance management web application inspired by *heyfinance.co* and your existing UI aesthetic (soft blush/cream background, deep sage/teal accent cards, clean rounded containers, bottom tab navigation).

* **Target Build Environment:** Google AI Studio (React + TypeScript + Tailwind CSS + Lucide Icons)
* **Backend & Persistence:** Firebase (Firebase Authentication, Cloud Firestore, Firebase Storage for statement uploads)
* **AI Capabilities (Gemini API):** Used exclusively for intelligent bank statement parsing (PDF/CSV extraction into structured, editable expense line items). *Note: No conversational AI chatbot in the Settle tab.*

---

## 2. Design System & Visual Aesthetic
Preserve the exact visual language established in the prototype:
* **Background Canvas:** Warm soft blush/alabaster (`#F7EAE8` / `#F9F1F0`)
* **Primary Brand Color:** Deep Sage / Slate Teal (`#3D7A6E` to `#488276` subtle gradient)
* **Surface Cards:** Crisp White (`#FFFFFF`) and Soft Mint-Gray (`#EEF5F2`) with rounded corners (`rounded-2xl` / `16px–20px`) and subtle borders (`#E2EAE6`).
* **Typography:** Clean geometric sans-serif (Inter / Plus Jakarta Sans), tabular numbers (`tabular-nums`) for all currency figures.
* **Navigation Architecture:**
  * **Solo / Unpaired State:** Bottom bar displays **Personal** (User's Name) + **Link Partner** CTA banner/modal trigger. The **Shared** and **Settle** tabs remain hidden until a couple connection is active.
  * **Paired Couple State:** Bottom navigation bar with 3 tabs:
    1. **Home (Shared):** Shared expenses, shared monthly budgets, and shared savings goals.
    2. **[User Name] (Personal):** Personal expenses, personal share of shared expenses, personal budgets, personal savings goals, and bank statement uploader.
    3. **Settle:** Deterministic balance calculation, custom split settlement tracker, and monthly PDF/CSV statement export.

---

## 3. Core Functional Specifications

### 3.1 Authentication & Account Lifecycle (Firebase Auth)
* **Sign Up / Login:** Email & Password + Google Sign-In via Firebase Authentication.
* **User Profile Setup:** Upon registration, user selects their **Display Name**, **Avatar**, and **Primary Base Currency** (e.g., `EUR €`, `USD $`, `GBP £`, `CHF`).
* **Account Deletion:** Complete cascade deletion or anonymization of user auth record and unlinking from any active couple space.

### 3.2 Couple Pairing, Privacy & Disconnection Flow
* **Unique Couple Code:** Every user account generates a unique, shareable alphanumeric couple code (e.g., `6b04c46fa30df6c8b609cfa1` or formatted 8-char code) stored in Firestore.
* **Joining Flow (Partner B joins Partner A):**
  1. Partner B enters Partner A's couple code in `Settings > Couple & connections`.
  2. A new `couples/{coupleId}` workspace is created/linked containing both `partner1Uid` and `partner2Uid`.
  3. **Data Preservation:** Partner B's existing pre-pairing personal expenses, personal budgets, and personal savings goals remain completely intact under their `users/{uid}` scope.
  4. Shared expenses logged going forward belong to `couples/{coupleId}`.
* **Personal Tab Visibility Toggle:**
  * By default, each user's **Personal Tab** is strictly private (`isPersonalVisibleToPartner: false`).
  * In `Settings > Couple & connections`, a user can toggle **"Allow partner to view my Personal tab"**. When enabled, their partner can switch to a read-only view of their personal expenses and personal goals.
* **Unlinking / Disconnecting:**
  * Either partner can click **"Disconnect Couple"** in Settings.
  * **Read-Only Archive:** Upon disconnection, the `couples/{coupleId}` document transitions to `status: "archived"`. Neither partner can add, edit, or delete historical shared expenses in that space, ensuring an immutable financial record.
  * Both partners retain permanent read-only access to the archived couple space and can export all historical records to CSV at any time.
  * Both users revert to Solo Mode and can generate/join a new couple code in the future.

### 3.3 Expense Management & Customizable Splitting
* **Expense Scopes:**
  * `Personal`: Paid by user, 100% owned by user (logged in Personal tab).
  * `Shared`: Logged in Shared tab (or converted from Personal), visible to both partners.
* **Customizable Split Engine:**
  When adding or editing a **Shared Expense**, the user selects who paid (`Partner 1` or `Partner 2`) and chooses one of four split modes:
  1. **50/50 Equal Split** (Default)
  2. **Custom Percentage Split** (e.g., 60% / 40% based on income ratio — app remembers user's preferred default ratio)
  3. **Exact Amount Split** (User enters exact base currency amounts for Partner 1 and Partner 2; must sum to total)
  4. **100% Owed by Partner** (Paid by Partner A on behalf of Partner B)
* **Filtering & Sorting:**
  * Both Personal and Shared lists support sorting by Date (newest/oldest) and Amount (high/low), and filtering by Category, Min/Max Amount, and Month.

### 3.4 Multi-Currency Support & Locked Exchange Rates
* **Currency Selector:** Users can log any expense in any major currency (`EUR`, `USD`, `GBP`, `CHF`, `JPY`, `CAD`, `AUD`, etc.).
* **Live Exchange Rate + Manual Override:**
  * When a foreign currency is selected, the app fetches the live exchange rate to the workspace's base currency (via a free FX API such as Frankfurter API `api.frankfurter.app` or ExchangeRate-API).
  * Displays the fetched rate (e.g., `1 USD = 0.92 EUR`) in an editable input field so the user can manually override it to match their exact bank card conversion rate.
* **Rate Locking:** Once saved, `originalAmount`, `originalCurrency`, `exchangeRate`, and `convertedBaseAmount` are permanently stored on the transaction document so historical totals never fluctuate with future market changes.

### 3.5 AI Bank Statement Upload & Staging Inbox
* **Upload Formats:** Supports `.pdf` bank statements and `.csv` transaction exports.
* **Gemini Extraction Pipeline:**
  * When a user uploads a statement in their Personal tab, the file is sent to the Gemini API (`gemini-2.5-flash`) with a strict JSON schema prompt to extract each line item: `date`, `merchant/description`, `amount`, `currency`, and `suggestedCategory`.
* **Editable Review & Triage Staging Screen:**
  * Extracted items appear in a **"Statement Review Inbox"** before committing to permanent ledgers.
  * For each line item, the user can:
    * Edit the description, amount, date, or category.
    * Toggle assignment: **Keep as Personal** or **Move to Shared** (and select the split ratio immediately).
    * Delete/ignore irrelevant lines (e.g., internal transfers or credit card payoffs).
  * Clicking **"Import Selected"** writes the finalized transactions to Firestore.

### 3.6 Monthly Category Budgets (Reset & Rollover)
* **Dual-Scope Budgets:** Users can set monthly spending limits per category (e.g., Groceries, Dining, Travel, Utilities, Shopping) separately for **Personal Budgets** and **Shared Couple Budgets**.
* **User-Selectable Rollover Behavior (Per Category):**
  * **Monthly Reset (`reset`):** Unused budget resets to `0` on the 1st of each month; new month starts fresh at the target limit.
  * **Rollover (`rollover`):** Unspent surplus (or overspent deficit, configurable) carries forward into the next month's available budget (e.g., €200 limit with €40 left over in November becomes €240 available in December).
* **Visual Progress Bars:** Color-coded progress indicators (Sage green `< 80%`, Amber `80–99%`, Coral/Red `>= 100%`).

### 3.7 Savings Goals (Personal & Shared)
* **Personal Savings Goals (Personal Tab):**
  * Private goals created and funded by the individual user (e.g., "Emergency Fund", "New Laptop").
* **Shared Savings Goals (Home / Shared Tab):**
  * Joint goals visible to both partners (e.g., "Summer Trip", "Apartment Deposit").
  * Tracks target amount, target date, total saved, and **individual contribution breakdown** (how much Partner 1 vs. Partner 2 contributed).
  * Users can log manual deposits/withdrawals toward any goal.

### 3.8 Settle Up & Monthly Statement Downloads (No AI Assistant)
* **Deterministic Balance Summary:**
  * Clearly displays who owes whom and the exact net amount (e.g., *"Karnac owes Yoda €22.50"*), calculated strictly from `totalPaidByPartner - totalShareOwedByPartner` across all unsettled shared expenses.
* **Record Settlement Action:**
  * A **"Record Settlement"** button allowing users to log a full or partial reimbursement payment between partners, creating a `settlement` transaction that zeroes or reduces the active balance.
* **Monthly Statement Export:**
  * Month/Year picker with one-click download options:
    * **Download CSV:** Detailed spreadsheet of all shared expenses, payer, split percentages, original & converted currencies, and settlement status for the selected month.
    * **Download PDF Summary:** Clean, printable monthly financial report showing category breakdowns, budget performance, savings goal progress, and settlement ledger.

---

## 4. Firestore Data Model Schema

```text
users/{uid}
  ├── email: string
  ├── displayName: string
  ├── avatarUrl: string | null
  ├── baseCurrency: string (default: "EUR")
  ├── coupleCode: string (unique 12-char invite code)
  ├── activeCoupleId: string | null
  ├── archivedCoupleIds: string[]
  ├── sharePersonalTabWithPartner: boolean (default: false)
  └── createdAt: timestamp

couples/{coupleId}
  ├── status: "active" | "archived"
  ├── partner1Uid: string
  ├── partner2Uid: string
  ├── partner1Name: string
  ├── partner2Name: string
  ├── baseCurrency: string
  ├── defaultSplitRatio: { partner1: number, partner2: number } (e.g., 50, 50)
  ├── createdAt: timestamp
  └── archivedAt: timestamp | null

expenses/{expenseId}
  ├── scope: "personal" | "shared"
  ├── ownerUid: string (for personal expenses)
  ├── coupleId: string | null (for shared expenses)
  ├── title: string
  ├── category: string
  ├── date: string (YYYY-MM-DD)
  ├── paidByUid: string
  ├── originalAmount: number
  ├── originalCurrency: string
  ├── exchangeRate: number (locked at creation)
  ├── baseAmount: number (originalAmount * exchangeRate)
  ├── splitType: "equal" | "percentage" | "exact" | "full_partner"
  ├── splits: { [uid: string]: number } (exact owed amount in baseCurrency per user)
  ├── isSettled: boolean
  ├── source: "manual" | "statement_import"
  └── createdAt: timestamp

settlements/{settlementId}
  ├── coupleId: string
  ├── fromUid: string (payer)
  ├── toUid: string (recipient)
  ├── amount: number (in couple baseCurrency)
  ├── date: string (YYYY-MM-DD)
  ├── note: string
  └── createdAt: timestamp

budgets/{budgetId}
  ├── scope: "personal" | "shared"
  ├── ownerId: string (uid if personal, coupleId if shared)
  ├── category: string
  ├── monthlyLimit: number
  ├── rolloverMode: "reset" | "rollover"
  └── createdAt: timestamp

savingsGoals/{goalId}
  ├── scope: "personal" | "shared"
  ├── ownerId: string (uid if personal, coupleId if shared)
  ├── title: string
  ├── targetAmount: number
  ├── currentAmount: number
  ├── targetDate: string | null
  ├── contributions: Array<{ uid: string, amount: number, date: string, note: string }>
  └── createdAt: timestamp
```

---

## 5. Implementation Roadmap for Google AI Studio
1. **Phase 1 — Foundation & Auth:** Set up Firebase config, Auth screens, Solo Personal Tab, and Couple Code generation/linking logic with Firestore security rules.
2. **Phase 2 — Core Expense & Split Engine:** Build the Add/Edit Expense modal with live FX rate lookup (`api.frankfurter.app`), manual rate override, and the 4 custom split modes.
3. **Phase 3 — Budgets & Savings Goals:** Implement category budgets with `reset` vs. `rollover` calculation helpers, plus Personal and Shared Savings Goals trackers.
4. **Phase 4 — AI Bank Statement Parser:** Integrate Gemini API file upload (PDF/CSV) to populate the editable Statement Review Inbox.
5. **Phase 5 — Settle Up & Exports:** Build the deterministic balance calculator, settlement recorder, Read-Only Archive state on disconnect, and CSV/PDF monthly statement generators.