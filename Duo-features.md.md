# DuoSpend

A modern, privacy-first personal and couples finance web application built with React and Firebase. DuoSpend lets individuals track personal finances independently or link accounts with a partner using a unique invite code to manage shared expenses, custom splits, budgets, and savings goals—without mandatory bank account linking.

## Key Features

- **Solo & Paired Modes:** Use DuoSpend standalone for personal tracking, or connect with a partner via a unique couple invite code while keeping pre-pairing personal history intact.
- **Privacy Controls:** Personal expenses stay private by default, with an optional permission toggle to grant view access to your partner. Disconnecting converts shared history into a read-only archive with CSV export.
- **Customizable Expense Splitting:** Split shared expenses 50/50, by custom percentages, exact amounts, or full single-payer coverage.
- **Bank Statement Parser:** Upload bank statements (PDF/CSV) to extract transactions into editable entries, letting you review, categorize, and decide which items to split.
- **Multi-Currency Support:** Log expenses in any currency with automatic historical exchange rate conversion locked to the transaction date (plus manual rate overrides).
- **Category Budgets & Savings Goals:** Set monthly category spending limits (with reset or rollover options) alongside dedicated personal and shared savings pots.
- **Monthly Statements & Settle Up:** Track running balances between partners, record settlements, and download clean monthly statements or CSV exports.

## Tech Stack

- **Frontend:** React, TypeScript, Tailwind CSS
- **Backend & Auth:** Firebase Authentication, Cloud Firestore, Firebase Storage
- **Document Parsing & Exports:** Client-side statement parser, CSV/PDF export utilities