# n8n-nodes-rhinotenders

Official **n8n Community Node** for **RhinoTenders Sourcing Connect ERP** (B2B e-Sourcing, Supplier Panel & KYB Sync, Purchase Requisitions, and Award Packages).

- **Zero runtime dependencies** (uses native `httpRequestWithAuthentication` for n8n Cloud verification compliance)
- **AI Agent Tool ready** (`usableAsTool: true`)
- **Draft-by-Default safety**: automated API calls never publish consultations, never email suppliers, and never award contracts without human buyer approval.

## Resources & Operations

- **Purchase Request**: `Create` (with deterministic `Idempotency-Key` & optional auto-conversion to draft RFQ/RFP/RFI), `List`
- **Supplier**: `List`, `Batch Upsert` (Odoo, Oracle Fusion/EBS, SAP S/4HANA, Ivalua, Generic ERP)
- **Consultation**: `List`, `Get Award Package`
- **Compliance (KYB)**: `Get Supplier Status` (by ERP External Reference or Supplier ID)

## Installation

In n8n (**Settings -> Community Nodes -> Install**):

```text
n8n-nodes-rhinotenders
```

## Credentials

1. Open **RhinoTenders Sourcing -> Integrations** at https://sourcing.rhinotenders.com/integration
2. Generate a scoped **Connect API Key** (`rt_conn_live_...`).
3. Create a **RhinoTenders Connect API** credential in n8n and paste your key.

## Links

- Documentation & Integration Guide: https://sourcing.rhinotenders.com/integration
- Open-Source Connectors (Odoo, Oracle, SAP, Postman, MCP): https://github.com/Meridtechnology/rhinotenders-sourcing-connect
- RhinoBid Tender Workspace Connectors: https://github.com/Meridtechnology/rhinobid-connect
