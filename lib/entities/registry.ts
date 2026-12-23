import { isAutoNumberedField } from "@/lib/numbering"
import { generatedEntities, moduleEntities } from "./generated"
import type { EntityConfig, FieldDef } from "./types"

const fieldOrder: Record<string, string[]> = {
  leads: [
    "title",
    "first_name",
    "last_name",
    "email",
    "phone",
    "owner_id",
    "score",
    "company",
    "annual_revenue",
    "industry",
    "stage_id",
    "source_id",
    "country",
    "region",
    "city",
    "postal_code",
    "location",
    "remarks",
  ],
}

const hiddenFields: Record<string, string[]> = {
  users: ["is_super_admin"],
  _all: ["client_uuid", "synced_at"],
  truckings: ["is_deleted"],
  organizations: ["settings"],
  approvals: ["remarks"],
  // Superseded by the employment-type master and per-address location fields.
  employees: [
    "employment_type",
    "province",
    "city_municipality",
    "barangay",
    "zip_code",
    // Education is now a repeatable child list.
    "highest_education",
    "school_name",
    "course",
    "year_graduated",
  ],
  leads: [
    "converted_account_id",
    "converted_at",
    "converted_opportunity_id",
    "converted_contact_id",
  ],
  // Hidden temporarily; contacts are created from the account form for now.
  contacts: ["account_id"],
  outlets: ["visit_frequency", "status"],
}

/**
 * The employees page shows only the Employees list. Departments and positions
 * have their own pages, and documents belong to the employee detail view, so
 * none of them should appear as tabs on /employees. Applied here (not in
 * generated.ts) so regeneration keeps this behaviour.
 */
const moduleViewEntities: Record<string, string[]> = {
  employees: ["employees"],
  visits: ["visit_plans", "routes", "route_stops", "visits", "visit_photos"],
}

/**
 * Columns added with `alter table` aren't fully understood by the entity
 * generator, so relations and fixed option lists are curated here.
 */
const activeStatusField: Partial<FieldDef> = {
  type: "select",
  notNull: true,
  hasDefault: true,
  options: [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
  ],
}

const fieldOverrides: Record<string, Record<string, Partial<FieldDef>>> = {
  truckings: {
    name: { label: "Truck Name", required: true },
    model: { label: "Model" },
    plate_number: { label: "Plate Number", required: true },
    capacity: { label: "Capacity", required: true },
    unit_of_volume_id: {
      label: "Unit of Volume",
      type: "relation",
      required: true,
      relation: { table: "uoms", field: "id", labelField: "name" },
    },
    remarks: { label: "Remarks", type: "textarea", wide: true },
    is_active: { label: "Active" },
    is_deleted: { label: "Deleted", readOnly: true },
  },
  departments: {
    manager_id: {
      label: "Manager",
      type: "relation",
      relation: { table: "employees", field: "id", labelField: "email" },
    },
    status: activeStatusField,
  },
  positions: {
    status: activeStatusField,
  },
  products: {
    uom_group_id: {
      label: "UOM Group",
      required: true,
      type: "relation",
      relation: { table: "uom_groups", field: "id", labelField: "name" },
    },
    default_uom_id: {
      label: "Default UOM",
      required: true,
      type: "relation",
      relation: { table: "uoms", field: "id", labelField: "name" },
    },
    base_uom_id: { hidden: true },
  },
  employees: {
    name_suffix: { label: "Suffix" },
    present_address: { wide: true },
    permanent_address: { wide: true },
    sex: {
      type: "select",
      options: [
        { value: "Male", label: "Male" },
        { value: "Female", label: "Female" },
        { value: "Other", label: "Other" },
      ],
    },
    civil_status: {
      type: "select",
      options: [
        { value: "Single", label: "Single" },
        { value: "Married", label: "Married" },
        { value: "Widowed", label: "Widowed" },
        { value: "Separated", label: "Separated" },
        { value: "Annulled", label: "Annulled" },
      ],
    },
    nationality: {
      type: "select",
      options: [
        { value: "Filipino", label: "Filipino" },
        { value: "Other", label: "Other" },
      ],
    },
    employment_type_id: {
      label: "Employment Type",
      type: "relation",
      relation: { table: "employment_types", field: "id", labelField: "type" },
    },
  },
  attendances: {
    employee_id: { label: "Employee", searchable: true },
    direction: {
      label: "Type",
      type: "select",
      required: true,
      notNull: true,
      options: [
        { value: "in", label: "Time In" },
        { value: "out", label: "Time Out" },
      ],
    },
    occurred_at: {
      label: "Time",
      type: "datetime",
      required: true,
      notNull: true,
    },
    location: { label: "Location" },
    photo: { label: "Photo" },
  },
  visits: {
    plan_id: {
      label: "Visit Plan",
      type: "relation",
      required: false,
      relation: { table: "visit_plans", field: "id", labelField: "name" },
    },
    employee_id: { label: "Employee", searchable: true },
    outlet_id: { label: "Outlet", searchable: true },
    route_id: { label: "Route" },
    planned_date: { label: "Planned Date", required: true },
  },
  outlets: {
    account_id: { searchable: true },
    outlet_type_id: {
      label: "Outlet Type",
      type: "relation",
      relation: { table: "outlet_types", field: "id", labelField: "name" },
    },
    territory_id: {
      label: "Territory",
      type: "relation",
      relation: { table: "territories", field: "id", labelField: "name" },
    },
    photos: {
      label: "Photos",
      type: "attachments",
      storageBucket: "attachments",
      accept: "image/*",
    },
  },
  accounts: {
    account_no: { label: "Account Number" },
    account_type_id: {
      label: "Account Type",
      type: "relation",
      relation: { table: "account_types", field: "id", labelField: "type" },
    },
    owner_id: { label: "Owner", searchable: true },
    source_id: {
      label: "Source",
      type: "relation",
      relation: { table: "account_sources", field: "id", labelField: "name" },
    },
    parent_account_id: {
      label: "Parent Account",
      type: "relation",
      relation: { table: "accounts", field: "id", labelField: "name" },
    },
    account_group_id: {
      label: "Account Group",
      type: "relation",
      relation: { table: "account_groups", field: "id", labelField: "name" },
    },
    rating: {
      type: "select",
      options: [
        { value: "Hot", label: "Hot" },
        { value: "Warm", label: "Warm" },
        { value: "Cold", label: "Cold" },
      ],
    },
    industry: { autocomplete: "industry" },
    ownership: {
      type: "select",
      options: [
        { value: "Privately Held", label: "Privately Held" },
        { value: "Public Company", label: "Public Company" },
        { value: "Partnership", label: "Partnership" },
        { value: "Sole Proprietorship", label: "Sole Proprietorship" },
        { value: "Non-profit", label: "Non-profit" },
        { value: "Government", label: "Government" },
      ],
    },
    description: { wide: true },
    billing_country: { autocomplete: "country" },
    billing_city: { autocomplete: "city" },
    billing_region: { autocomplete: "region" },
    billing_zip: { label: "Billing Zip Code" },
    shipping_country: { autocomplete: "country" },
    shipping_city: { autocomplete: "city" },
    shipping_region: { autocomplete: "region" },
    shipping_zip: { label: "Shipping Zip Code" },
  },
  contacts: {
    is_primary: { label: "Primary" },
    owner_id: {
      label: "Owner",
      type: "relation",
      relation: { table: "employees", field: "id", labelField: "email" },
    },
    phone: { label: "Contact Number" },
    phone2: { label: "Secondary Contact Number" },
    date_of_birth: { label: "Birth Date" },
    source_id: {
      label: "Source",
      type: "relation",
      relation: { table: "contact_sources", field: "id", labelField: "name" },
    },
    parent_contact_id: {
      label: "Parent Contact",
      type: "relation",
      relation: { table: "contacts", field: "id", labelField: "first_name" },
    },
    country: { autocomplete: "country" },
    state: { autocomplete: "region" },
    city: { autocomplete: "city" },
  },
  leads: {
    title: { required: true, wide: true },
    phone: { label: "Contact Number" },
    company: { wide: true },
    location: { wide: true, type: "textarea", label: "Location" },
    postal_code: { label: "Zip Code" },
    stage_id: {
      label: "Stage",
      type: "relation",
      relation: { table: "lead_stages", field: "id", labelField: "name" },
    },
    source_id: {
      label: "Source",
      type: "relation",
      relation: { table: "lead_sources", field: "id", labelField: "name" },
    },
    first_name: { required: true, notNull: true },
    industry: { autocomplete: "industry" },
    annual_revenue: { label: "Annual Revenue" },
    country: { autocomplete: "country" },
    region: { autocomplete: "region" },
    city: { autocomplete: "city" },
  },
  opportunities: {
    opportunity_name: { wide: true },
    account_id: { label: "Account", searchable: true, wide: true },
    description: { wide: true },
    stage_id: {
      label: "Stage",
      type: "relation",
      relation: {
        table: "opportunity_stages",
        field: "id",
        labelField: "name",
      },
    },
    owner_id: { label: "Owner", searchable: true },
    source_id: {
      label: "Lead Source",
      type: "relation",
      relation: { table: "lead_sources", field: "id", labelField: "name" },
    },
  },
  expenses: {
    report_id: { label: "Report" },
    employee_id: { label: "Employee" },
    category_id: { label: "Category" },
    outlet_id: {
      label: "Outlet",
      type: "relation",
      relation: { table: "outlets", field: "id", labelField: "name" },
    },
    attachment_path: {
      label: "Attachment",
      type: "file",
      storageBucket: "expense-receipts",
    },
  },
  expense_reports: {
    total_expense: { label: "Total Expense", readOnly: true },
    total_reimbursable: { label: "Total Reimbursable", readOnly: true },
    approved_amount: { label: "Approved Amount", readOnly: true },
  },
}

/** Columns computed from other fields rather than read from the database. */
const virtualColumns: Record<string, string[]> = {
  employees: ["full_name"],
  accounts: ["contact_number"],
  cash_advances: ["department", "position"],
  leads: ["converted_opportunity", "converted_contact", "converted_account"],
}

const displayColumns: Record<string, string[]> = {
  truckings: [
    "name",
    "model",
    "plate_number",
    "capacity",
    "unit_of_volume_id",
    "is_active",
  ],
  users: ["full_name", "email", "status", "last_login_at"],
  roles: ["name", "description"],
  organizations: ["name", "code", "timezone", "currency_code"],
  audit_logs: ["created_at", "user_id", "module", "entity_type", "action"],
  employees: [
    "employee_no",
    "full_name",
    "department_id",
    "manager_id",
    "status",
    "is_field_staff",
  ],
  departments: ["name", "code", "description", "manager_id", "status"],
  positions: [
    "title",
    "grade",
    "job_level",
    "min_salary",
    "max_salary",
    "status",
    "description",
  ],
  attendances: [
    "employee_id",
    "work_date",
    "direction",
    "occurred_at",
    "status",
  ],
  leaves: [
    "employee_id",
    "leave_type_id",
    "start_date",
    "end_date",
    "days",
    "status",
  ],
  accounts: [
    "name",
    "account_no",
    "account_type_id",
    "source_id",
    "owner_id",
    "contact_number",
    "status",
  ],
  contacts: ["first_name", "last_name", "title", "email", "phone", "source_id"],
  leads: [
    "title",
    "first_name",
    "last_name",
    "email",
    "stage_id",
    "source_id",
    "industry",
    "annual_revenue",
    "converted_opportunity",
    "converted_contact",
    "converted_account",
  ],
  opportunities: [
    "opportunity_name",
    "account_id",
    "stage_id",
    "amount",
    "quantity",
    "close_date",
    "email",
    "source_id",
    "owner_id",
  ],
  outlets: [
    "outlet_code",
    "name",
    "outlet_type_id",
    "territory_id",
    "tier",
    "status",
  ],
  outlet_types: ["code", "name", "description", "sort_order", "status"],
  outlet_territories: ["name", "level", "parent_id"],
  products: ["sku", "name", "brand_id", "product_type_id", "uom_group_id", "default_uom_id", "is_active"],
  orders: [
    "order_no",
    "order_date",
    "account_id",
    "status",
    "grand_total",
    "currency_code",
  ],
  invoices: [
    "invoice_no",
    "invoice_date",
    "due_date",
    "total",
    "amount_paid",
    "status",
  ],
  expenses: [
    "outlet_id",
    "category_id",
    "date_from",
    "date_to",
    "employee_id",
    "amount",
    "is_reimbursable",
    "status",
  ],
  expense_reports: [
    "title",
    "employee_id",
    "total_expense",
    "total_reimbursable",
    "approved_amount",
    "status",
  ],
  service_tickets: ["ticket_no", "title", "priority", "status", "sla_due_at"],
  announcements: ["title", "is_pinned", "publish_at", "expires_at"],
  approval_workflows: ["name", "module", "is_active"],
  approvals: ["entity_type", "entity_id", "level", "approver_id", "status"],
  visits: ["plan_id", "employee_id", "outlet_id", "planned_date", "status"],
  visit_plans: ["name", "plan_month", "employee_id", "status"],
}

/**
 * Generated parent/child metadata can't be expressed in the migration SQL for
 * curated relations. Visit details are children of their monthly plan.
 */
const parentOverrides: Record<string, { field: string; table: string }> = {
  visits: { field: "plan_id", table: "visit_plans" },
}
const childOverrides: Record<string, boolean> = {
  visits: true,
}

/**
 * Master data created after the generator tables. Kept here so regeneration
 * of generated.ts doesn't drop it.
 */
const manualEntities: Record<string, EntityConfig> = {
  uoms: {
    key: "uoms",
    module: "products",
    title: "Units of Measure",
    singular: "Unit of Measure",
    table: "uoms",
    fields: [
      { name: "code", label: "UOM Code", type: "text", required: true, notNull: true },
      { name: "name", label: "UOM Name", type: "text", required: true, notNull: true },
      { name: "length", label: "Length", type: "number", required: false, notNull: false },
      { name: "width", label: "Width", type: "number", required: false, notNull: false },
      { name: "height", label: "Height", type: "number", required: false, notNull: false },
      { name: "volume", label: "Volume", type: "number", required: false, notNull: false },
      { name: "weight", label: "Weight", type: "number", required: false, notNull: false },
    ],
    columns: ["code", "name", "length", "width", "height", "volume", "weight"],
    searchColumns: ["code", "name"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  uom_groups: {
    key: "uom_groups",
    module: "products",
    title: "UOM Groups",
    singular: "UOM Group",
    table: "uom_groups",
    fields: [
      { name: "code", label: "UOM Group Code", type: "text", required: true, notNull: true, autoGenerated: true },
      { name: "name", label: "Group Name", type: "text", required: true, notNull: true },
      { name: "description", label: "Group Description", type: "textarea", required: false, notNull: false },
      { ...activeStatusField, name: "status", label: "Status", type: "select" },
    ],
    columns: ["code", "name", "description", "status"],
    searchColumns: ["code", "name"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  uom_group_definitions: {
    key: "uom_group_definitions",
    module: "products",
    title: "UOM Group Definitions",
    singular: "UOM Group Definition",
    table: "uom_group_definitions",
    fields: [
      { name: "uom_group_id", label: "UOM Group", type: "relation", required: true, notNull: true, relation: { table: "uom_groups", field: "id", labelField: "name" } },
      { name: "alt_qty", label: "Alt Qty", type: "number", required: true, notNull: true },
      { name: "alt_uom_id", label: "Alt UOM", type: "relation", required: true, notNull: true, relation: { table: "uoms", field: "id", labelField: "name" } },
      { name: "base_qty", label: "Base Qty", type: "number", required: true, notNull: true },
      { name: "base_uom_id", label: "Base UOM", type: "relation", required: true, notNull: true, relation: { table: "uoms", field: "id", labelField: "name" } },
    ],
    columns: ["uom_group_id", "alt_qty", "alt_uom_id", "base_qty", "base_uom_id"],
    searchColumns: [],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
    child: true,
    primaryKeys: ["id"],
    parent: { field: "uom_group_id", table: "uom_groups" },
  },
  truckings: {
    key: "truckings",
    module: "trucking",
    title: "Trucking",
    singular: "Truck",
    table: "truckings",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, notNull: true },
      { name: "model", label: "Model", type: "text", required: false },
      { name: "plate_number", label: "Plate Number", type: "text", required: true, notNull: true },
      { name: "capacity", label: "Capacity", type: "number", required: false, notNull: true, hasDefault: true },
      {
        name: "unit_of_volume_id",
        label: "Unit of Volume",
        type: "relation",
        required: false,
        relation: { table: "uoms", field: "id", labelField: "name" },
      },
      { name: "remarks", label: "Remarks", type: "textarea", required: false, wide: true },
      { name: "is_active", label: "Is Active", type: "checkbox", required: false, notNull: true, hasDefault: true },
      { name: "is_deleted", label: "Is Deleted", type: "checkbox", required: false, notNull: true, hasDefault: true, readOnly: true },
    ],
    columns: ["name", "model", "plate_number", "capacity", "unit_of_volume_id", "is_active"],
    searchColumns: ["name", "model", "plate_number"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  employment_types: {
    key: "employment_types",
    module: "employees",
    title: "Employment Types",
    singular: "Employment Type",
    table: "employment_types",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "type",
        label: "Type",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
    ],
    columns: ["code", "type", "description"],
    searchColumns: ["code", "type"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  employee_education: {
    key: "employee_education",
    module: "employees",
    title: "Education History",
    singular: "Education",
    table: "employee_education",
    fields: [
      { name: "employee_id", label: "Employee", type: "relation", required: true, notNull: true, relation: { table: "employees", field: "id", labelField: "email" } },
      { name: "school_name", label: "School", type: "text", required: true, notNull: true },
      {
        name: "education_level",
        label: "Education Level",
        type: "select",
        required: false,
        options: [
          { value: "Elementary", label: "Elementary" },
          { value: "High School", label: "High School" },
          { value: "Senior High School", label: "Senior High School" },
          { value: "Vocational", label: "Vocational" },
          { value: "College", label: "College" },
          { value: "Postgraduate", label: "Postgraduate" },
        ],
      },
      { name: "course", label: "Course", type: "text", required: false },
      {
        name: "year_graduated",
        label: "Year Graduated",
        type: "number",
        required: false,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
    ],
    columns: ["school_name", "education_level", "course", "year_graduated"],
    searchColumns: ["school_name", "course"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: false,
    child: true,
    primaryKeys: ["id"],
    parent: { field: "employee_id", table: "employees" },
  },
  account_types: {
    key: "account_types",
    module: "accounts",
    title: "Account Types",
    singular: "Account Type",
    table: "account_types",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "type",
        label: "Type",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
    ],
    columns: ["code", "type", "description"],
    searchColumns: ["code", "type"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  account_sources: {
    key: "account_sources",
    module: "accounts",
    title: "Account Sources",
    singular: "Account Source",
    table: "account_sources",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: false,
        notNull: true,
        hasDefault: true,
      },
      { ...activeStatusField, name: "status", label: "Status", type: "select" },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  account_groups: {
    key: "account_groups",
    module: "accounts",
    title: "Account Groups",
    singular: "Account Group",
    table: "account_groups",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
    ],
    columns: ["code", "name", "description"],
    searchColumns: ["code", "name"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  outlet_types: {
    key: "outlet_types",
    module: "outlets",
    title: "Outlet Types",
    singular: "Outlet Type",
    table: "outlet_types",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: false,
        notNull: true,
        hasDefault: true,
      },
      { ...activeStatusField, name: "status", label: "Status", type: "select" },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  outlet_territories: {
    key: "outlet_territories",
    module: "outlets",
    title: "Territories",
    singular: "Territory",
    table: "territories",
    fields: [
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "level",
        label: "Level",
        type: "text",
        required: true,
        notNull: true,
        hint: "For example: region, area, or territory.",
      },
      {
        name: "parent_id",
        label: "Parent Territory",
        type: "relation",
        required: false,
        relation: { table: "territories", field: "id", labelField: "name" },
      },
      {
        name: "boundary",
        label: "Boundary",
        type: "text",
        required: false,
        wide: true,
        hint: "Optional WKT polygon for mapping and geofence reports.",
      },
    ],
    columns: ["name", "level", "parent_id"],
    searchColumns: ["name", "level"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
  },
  visit_plans: {
    key: "visit_plans",
    module: "visits",
    title: "Visit Plans",
    singular: "Visit Plan",
    table: "visit_plans",
    fields: [
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "plan_month",
        label: "Plan Month",
        type: "date",
        required: true,
        notNull: true,
        hint: "Select the coverage month (saved as the 1st of the month).",
      },
      {
        name: "employee_id",
        label: "Employee",
        type: "relation",
        required: false,
        relation: { table: "employees", field: "id", labelField: "email" },
      },
      {
        name: "territory_id",
        label: "Territory",
        type: "relation",
        required: false,
        relation: { table: "territories", field: "id", labelField: "name" },
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: false,
        notNull: true,
        hasDefault: true,
        options: [
          { value: "draft", label: "Draft" },
          { value: "active", label: "Active" },
          { value: "completed", label: "Completed" },
          { value: "cancelled", label: "Cancelled" },
        ],
      },
      {
        name: "notes",
        label: "Notes",
        type: "textarea",
        required: false,
        wide: true,
      },
    ],
    columns: ["name", "plan_month", "employee_id", "status"],
    searchColumns: ["name"],
    defaultOrder: "plan_month",
    readOnly: false,
    tenantScoped: true,
  },
  addresses: {
    key: "addresses",
    module: "accounts",
    title: "Addresses",
    singular: "Address",
    table: "addresses",
    fields: [
      {
        name: "account_id",
        label: "Account",
        type: "relation",
        required: true,
        notNull: true,
        relation: { table: "accounts", field: "id", labelField: "name" },
      },
      {
        name: "address_type",
        label: "Address Type",
        type: "select",
        required: true,
        notNull: true,
        options: [
          { value: "billing", label: "Billing" },
          { value: "shipping", label: "Shipping" },
          { value: "both", label: "Both" },
        ],
      },
      { name: "label", label: "Label", type: "text", required: false },
      {
        name: "line1",
        label: "Line 1",
        type: "text",
        required: true,
        notNull: true,
      },
      { name: "line2", label: "Line 2", type: "text", required: false },
      { name: "barangay", label: "Barangay", type: "text", required: false },
      {
        name: "city",
        label: "City",
        type: "text",
        required: true,
        notNull: true,
      },
      { name: "province", label: "Province", type: "text", required: false },
      {
        name: "postal_code",
        label: "Postal Code",
        type: "text",
        required: false,
      },
      {
        name: "country_code",
        label: "Country Code",
        type: "text",
        required: true,
        notNull: true,
        hasDefault: true,
      },
      {
        name: "contact_id",
        label: "Contact",
        type: "relation",
        required: false,
        relation: { table: "contacts", field: "id", labelField: "first_name" },
      },
      {
        name: "is_default",
        label: "Default",
        type: "checkbox",
        required: false,
        notNull: true,
        hasDefault: true,
      },
      {
        name: "is_active",
        label: "Active",
        type: "checkbox",
        required: false,
        notNull: true,
        hasDefault: true,
      },
    ],
    columns: ["address_type", "label", "line1", "city", "is_default"],
    searchColumns: ["label", "line1", "city"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: false,
    child: true,
    primaryKeys: ["id"],
    parent: { field: "account_id", table: "accounts" },
  },
  lead_stages: {
    key: "lead_stages",
    module: "leads",
    title: "Lead Stages",
    singular: "Lead Stage",
    table: "lead_stages",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: true,
        notNull: true,
        hasDefault: true,
      },
      { ...activeStatusField, name: "status", label: "Status", type: "select" },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  lead_sources: {
    key: "lead_sources",
    module: "leads",
    title: "Lead Sources",
    singular: "Lead Source",
    table: "lead_sources",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: true,
        notNull: true,
        hasDefault: true,
      },
      { ...activeStatusField, name: "status", label: "Status", type: "select" },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  contact_sources: {
    key: "contact_sources",
    module: "accounts",
    title: "Contact Sources",
    singular: "Contact Source",
    table: "contact_sources",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: true,
        notNull: true,
        hasDefault: true,
      },
      { ...activeStatusField, name: "status", label: "Status", type: "select" },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  cash_advances: {
    key: "cash_advances",
    module: "expenses",
    title: "Cash Advances",
    singular: "Cash Advance",
    table: "cash_advances",
    fields: [
      {
        name: "employee_id",
        label: "Employee",
        type: "relation",
        required: true,
        notNull: true,
        relation: { table: "employees", field: "id", labelField: "email" },
      },
      {
        name: "date_from",
        label: "Date From",
        type: "date",
        required: true,
        notNull: true,
      },
      { name: "date_to", label: "Date To", type: "date", required: false },
      {
        name: "purpose_id",
        label: "Purpose",
        type: "relation",
        required: false,
        relation: {
          table: "cash_advance_purposes",
          field: "id",
          labelField: "name",
        },
      },
      {
        name: "purpose_other",
        label: "Specify Purpose",
        type: "text",
        required: false,
        hint: "Fill this in when Purpose is Others.",
        showWhenRelation: { field: "purpose_id", label: "Others" },
      },
      {
        name: "amount",
        label: "Amount",
        type: "number",
        required: true,
        notNull: true,
      },
      {
        name: "attachment_path",
        label: "Attachment",
        type: "file",
        required: false,
        storageBucket: "expense-receipts",
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: false,
        notNull: true,
        hasDefault: true,
        options: [
          { value: "draft", label: "Draft" },
          { value: "approved", label: "Approved" },
          { value: "released", label: "Released" },
          { value: "settled", label: "Settled" },
          { value: "cancelled", label: "Cancelled" },
        ],
      },
    ],
    columns: [
      "employee_id",
      "department",
      "position",
      "purpose_id",
      "date_from",
      "date_to",
      "amount",
      "status",
    ],
    searchColumns: ["purpose_other"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
    parent: { field: "employee_id", table: "employees" },
  },
  cash_advance_purposes: {
    key: "cash_advance_purposes",
    module: "expenses",
    title: "Cash Advance Purposes",
    singular: "Cash Advance Purpose",
    table: "cash_advance_purposes",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: false,
        notNull: true,
        hasDefault: true,
        placeholder: "0",
      },
      {
        ...activeStatusField,
        name: "status",
        label: "Status",
        type: "select",
        required: true,
      },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name", "description"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  bdf_areas: {
    key: "bdf_areas",
    module: "expenses",
    title: "BDF Areas",
    singular: "BDF Area",
    table: "bdf_areas",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: false,
        notNull: true,
        hasDefault: true,
        placeholder: "0",
      },
      {
        ...activeStatusField,
        name: "status",
        label: "Status",
        type: "select",
        required: true,
      },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name", "description"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  bdf_categories: {
    key: "bdf_categories",
    module: "expenses",
    title: "BDF Categories",
    singular: "BDF Category",
    table: "bdf_categories",
    fields: [
      {
        name: "code",
        label: "Code",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "name",
        label: "Name",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "sort_order",
        label: "Sort Order",
        type: "number",
        required: false,
        notNull: true,
        hasDefault: true,
        placeholder: "0",
      },
      {
        ...activeStatusField,
        name: "status",
        label: "Status",
        type: "select",
        required: true,
      },
    ],
    columns: ["code", "name", "description", "sort_order", "status"],
    searchColumns: ["code", "name", "description"],
    defaultOrder: "sort_order",
    readOnly: false,
    tenantScoped: true,
  },
  bdf_reports: {
    key: "bdf_reports",
    module: "expenses",
    title: "BDF Reports",
    singular: "BDF Report",
    table: "bdf_reports",
    fields: [
      {
        name: "outlet_id",
        label: "Outlet",
        type: "relation",
        required: false,
        relation: { table: "outlets", field: "id", labelField: "name" },
      },
      {
        name: "area_id",
        label: "Area",
        type: "relation",
        required: false,
        relation: { table: "bdf_areas", field: "id", labelField: "name" },
      },
      {
        name: "date_from",
        label: "Date From",
        type: "date",
        required: true,
        notNull: true,
      },
      { name: "date_to", label: "Date To", type: "date", required: false },
      {
        name: "account_id",
        label: "Account",
        type: "relation",
        required: false,
        relation: { table: "accounts", field: "id", labelField: "name" },
      },
      {
        name: "address",
        label: "Address",
        type: "textarea",
        required: false,
        wide: true,
      },
      {
        name: "employee_id",
        label: "Employee",
        type: "relation",
        required: true,
        notNull: true,
        relation: { table: "employees", field: "id", labelField: "email" },
      },
      {
        name: "category_id",
        label: "Category",
        type: "relation",
        required: false,
        relation: { table: "bdf_categories", field: "id", labelField: "name" },
      },
      {
        name: "attachment_paths",
        label: "Attachments",
        type: "attachments",
        required: false,
        storageBucket: "expense-receipts",
      },
    ],
    columns: [
      "outlet_id",
      "area_id",
      "date_from",
      "date_to",
      "account_id",
      "employee_id",
      "category_id",
    ],
    searchColumns: ["address"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
    parent: { field: "employee_id", table: "employees" },
  },
  bdf_items: {
    key: "bdf_items",
    module: "expenses",
    title: "BDF Items",
    singular: "BDF Item",
    table: "bdf_items",
    fields: [
      {
        name: "report_id",
        label: "Report",
        type: "relation",
        required: true,
        notNull: true,
        relation: { table: "bdf_reports", field: "id", labelField: "id" },
      },
      {
        name: "employee_id",
        label: "Employee",
        type: "relation",
        required: true,
        notNull: true,
        relation: { table: "employees", field: "id", labelField: "email" },
      },
      {
        name: "particular",
        label: "Particular",
        type: "text",
        required: true,
        notNull: true,
      },
      {
        name: "qty",
        label: "Qty",
        type: "number",
        required: true,
        notNull: true,
      },
      {
        name: "unit_amount",
        label: "Unit Amount",
        type: "number",
        required: true,
        notNull: true,
      },
      {
        name: "total_amount",
        label: "Total Amount",
        type: "number",
        required: false,
        readOnly: true,
      },
      {
        name: "date",
        label: "Date",
        type: "date",
        required: true,
        notNull: true,
      },
      { name: "remarks", label: "Remarks", type: "textarea", required: false },
      {
        name: "attachment_path",
        label: "Attachment",
        type: "file",
        required: false,
        storageBucket: "expense-receipts",
      },
    ],
    columns: [
      "report_id",
      "employee_id",
      "particular",
      "qty",
      "unit_amount",
      "total_amount",
      "date",
    ],
    searchColumns: ["particular", "remarks"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
    parent: { field: "report_id", table: "bdf_reports" },
  },
  field_expenses: {
    key: "field_expenses",
    module: "expenses",
    title: "Field Expenses",
    singular: "Field Expense",
    table: "field_expenses",
    fields: [
      {
        name: "employee_id",
        label: "Employee",
        type: "relation",
        required: true,
        notNull: true,
        relation: { table: "employees", field: "id", labelField: "email" },
      },
      {
        name: "expense_date",
        label: "Expense Date",
        type: "date",
        required: true,
        notNull: true,
      },
      {
        name: "category_id",
        label: "Category",
        type: "relation",
        required: false,
        relation: {
          table: "expense_categories",
          field: "id",
          labelField: "name",
        },
      },
      {
        name: "visit_id",
        label: "Visit",
        type: "relation",
        required: false,
        relation: { table: "visits", field: "id", labelField: "planned_date" },
      },
      {
        name: "amount",
        label: "Amount",
        type: "number",
        required: true,
        notNull: true,
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        required: false,
      },
      {
        name: "receipt_url",
        label: "Receipt URL",
        type: "text",
        required: false,
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: false,
        notNull: true,
        hasDefault: true,
        options: [
          { value: "draft", label: "Draft" },
          { value: "submitted", label: "Submitted" },
          { value: "approved", label: "Approved" },
          { value: "rejected", label: "Rejected" },
        ],
      },
    ],
    columns: ["employee_id", "expense_date", "category_id", "amount", "status"],
    searchColumns: ["description"],
    defaultOrder: "created_at",
    readOnly: false,
    tenantScoped: true,
    parent: { field: "employee_id", table: "employees" },
  },
}

export const entities: Record<string, EntityConfig> = Object.fromEntries(
  [...Object.entries(generatedEntities), ...Object.entries(manualEntities)].map(
    ([key, config]) => {
      const hidden = [
        ...(hiddenFields._all ?? []),
        ...(hiddenFields[key] ?? []),
      ]
      const orderedNames = fieldOrder[key]
      const fields = config.fields
        .filter((field) => !hidden.includes(field.name))
        .sort((a, b) => {
          if (!orderedNames) return 0
          const ai = orderedNames.indexOf(a.name)
          const bi = orderedNames.indexOf(b.name)
          if (ai === -1 && bi === -1) return 0
          if (ai === -1) return 1
          if (bi === -1) return -1
          return ai - bi
        })
        .map((field) => {
          const resolved = {
            ...field,
            ...(fieldOverrides[key]?.[field.name] ?? {}),
          }
          const withOwner =
            field.name === "owner_id"
              ? { ...resolved, readOnly: true }
              : resolved
          return isAutoNumberedField(config.table, field.name)
            ? { ...withOwner, autoGenerated: true }
            : withOwner
        })
      if (key === "outlets") {
        const idx = fields.findIndex((f) => f.name === "outlet_type_id")
        if (idx >= 0) {
          const [f] = fields.splice(idx, 1)
          const nameIdx = fields.findIndex((x) => x.name === "name")
          fields.splice(nameIdx >= 0 ? nameIdx + 1 : 1, 0, f)
        }
        const photosIdx = fields.findIndex((f) => f.name === "photos")
        if (photosIdx >= 0 && photosIdx !== fields.length - 1) {
          const [photosField] = fields.splice(photosIdx, 1)
          fields.push(photosField)
        }
      }

      if (key === "products") {
        const ensure = (name: string, def: FieldDef) => {
          if (!fields.some((f) => f.name === name)) fields.push(def)
        }
        ensure("uom_group_id", {
          name: "uom_group_id",
          label: "UOM Group",
          type: "relation",
          required: true,
          notNull: true,
          relation: { table: "uom_groups", field: "id", labelField: "name" },
        })
        ensure("default_uom_id", {
          name: "default_uom_id",
          label: "Default UOM",
          type: "relation",
          required: true,
          notNull: false,
          relation: { table: "uoms", field: "id", labelField: "name" },
        })
        // Hide legacy base_uom_id if present
        const baseIdx = fields.findIndex((f) => f.name === "base_uom_id")
        if (baseIdx >= 0) fields[baseIdx] = { ...fields[baseIdx], hidden: true, required: false }
        // Re-apply ordering for injected fields
        const orderedNames2 = fieldOrder[key]
        if (orderedNames2) {
          fields.sort((a, b) => {
            const ai = orderedNames2.indexOf(a.name)
            const bi = orderedNames2.indexOf(b.name)
            if (ai === -1 && bi === -1) return 0
            if (ai === -1) return 1
            if (bi === -1) return -1
            return ai - bi
          })
        }
      }

      const preferred = displayColumns[key]
      const columns = preferred
        ? preferred.filter(
            (name) =>
              fields.some((field) => field.name === name) ||
              (virtualColumns[key] ?? []).includes(name)
          )
        : config.columns

      return [
        key,
        {
          ...config,
          fields,
          columns: columns.length ? columns : config.columns,
          searchColumns: config.searchColumns.filter((name) =>
            fields.some((field) => field.name === name)
          ),
          ...(parentOverrides[key] ? { parent: parentOverrides[key] } : {}),
          ...(key in childOverrides ? { child: childOverrides[key] } : {}),
        } satisfies EntityConfig,
      ]
    }
  )
)

export function getEntity(key: string) {
  return entities[key] ?? null
}

export function entitiesForModule(module: string): EntityConfig[] {
  const manualModuleEntities: Record<string, string[]> = {
    trucking: ["truckings"],
  }
  const keys = moduleViewEntities[module] ?? moduleEntities[module] ?? manualModuleEntities[module] ?? []
  return keys
    .map((key) => entities[key])
    .filter(
      (config): config is EntityConfig => Boolean(config) && !config.child
    )
}

/** Child tables that belong to a parent entity, keyed by parent entity key. */
export function childEntitiesFor(parentKey: string): EntityConfig[] {
  return Object.values(entities).filter(
    (config) => config.child && config.parent?.table === parentKey
  )
}

export function moduleForEntity(key: string) {
  return entities[key]?.module ?? null
}

export function fieldByName(
  config: EntityConfig,
  name: string
): FieldDef | undefined {
  return config.fields.find((field) => field.name === name)
}
