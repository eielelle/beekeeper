"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import * as React from "react"

import { MODULE_GROUPS, MODULES } from "@/lib/modules"
import { cn } from "@/lib/utils"
import {
  BadgeDollarSignIcon,
  BoxesIcon,
  Building2Icon,
  CalendarDaysIcon,
  ChevronDownIcon,
  ClockIcon,
  ContactIcon,
  ChevronRightIcon,
  LayoutDashboardIcon,
  MapPinIcon,
  PackageIcon,
  StoreIcon,
  TargetIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react"

export function AppNav({
  allowedSlugs,
  onNavigate,
}: {
  allowedSlugs: string[]
  onNavigate?: () => void
}) {
  const pathname = usePathname()
  const allowed = new Set(allowedSlugs)

  const [employeeOpen, setEmployeeOpen] = React.useState(false)
  const [employeeConfigOpen, setEmployeeConfigOpen] = React.useState(false)
  const [outletOpen, setOutletOpen] = React.useState(false)
  const [outletConfigOpen, setOutletConfigOpen] = React.useState(false)
  const [visitsOpen, setVisitsOpen] = React.useState(false)
  const [inventoryOpen, setInventoryOpen] = React.useState(false)
  const [productOpen, setProductOpen] = React.useState(false)
  const [productConfigOpen, setProductConfigOpen] = React.useState(false)
  const [accountsOpen, setAccountsOpen] = React.useState(false)
  const [accountsConfigOpen, setAccountsConfigOpen] = React.useState(false)
  const [leadsOpen, setLeadsOpen] = React.useState(false)
  const [leadStagesConfigOpen, setLeadStagesConfigOpen] = React.useState(false)
  const [opportunitiesOpen, setOpportunitiesOpen] = React.useState(false)
  const [opportunityStagesOpen, setOpportunityStagesOpen] = React.useState(false)
  const [expensesOpen, setExpensesOpen] = React.useState(false)
  const [expenseConfigOpen, setExpenseConfigOpen] = React.useState(false)
  const [bdfOpen, setBdfOpen] = React.useState(false)
  const [fieldExpenseOpen, setFieldExpenseOpen] = React.useState(false)
  const [contactsOpen, setContactsOpen] = React.useState(false)
  const [contactsConfigOpen, setContactsConfigOpen] = React.useState(false)
  const [attendanceOpen, setAttendanceOpen] = React.useState(false)
  const [leavesOpen, setLeavesOpen] = React.useState(false)
  const [leavesConfigOpen, setLeavesConfigOpen] = React.useState(false)

  const showEmployee = allowed.has("employees")
  const showAttendance = allowed.has("attendance")
  const showLeaves = allowed.has("leaves")
  const showContacts = allowed.has("accounts")
  const showLeads = allowed.has("leads")
  const showOpportunities = allowed.has("opportunities")
  const showOutlets = allowed.has("outlets")
  const showVisits = allowed.has("visits")
  const showInventory = allowed.has("inventory")
  const showProduct = allowed.has("products")
  const showAccounts = allowed.has("accounts")
  const showExpenses = allowed.has("expenses")

  const subItemClass = (active: boolean) =>
    cn(
      "group flex h-7 items-center gap-2 rounded-none px-2 pl-7 text-xs transition-colors",
      active
        ? "bg-sidebar-accent text-sidebar-accent-foreground"
        : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
    )

  const nestedItemClass = (active: boolean) =>
    cn(
      "group flex h-7 items-center gap-2 rounded-none px-2 pl-10 text-xs transition-colors",
      active
        ? "bg-sidebar-accent text-sidebar-accent-foreground"
        : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
    )

  return (
    <nav aria-label="Modules" className="flex flex-col gap-5 px-3 pb-6">
      {MODULE_GROUPS.map((group) => {
        const modules = MODULES.filter((module) => {
          if (!allowed.has(module.slug)) return false
          if (module.group !== group.id) return false
          // Render employees/outlets as nested sections instead of flat module links.
          if (group.id === "people" && module.slug === "employees") return false
          if (group.id === "people" && module.slug === "attendance") return false
          if (group.id === "people" && module.slug === "leaves") return false
          if (group.id === "operations" && module.slug === "outlets") return false
          if (group.id === "operations" && module.slug === "visits") return false
          if (group.id === "operations" && module.slug === "tracking") return false
          if (group.id === "inventory" && module.slug === "inventory") return false
          if (group.id === "inventory" && module.slug === "products") return false
          if (group.id === "revenue" && module.slug === "accounts") return false
          if (group.id === "revenue" && module.slug === "leads") return false
          if (group.id === "revenue" && module.slug === "opportunities") return false
          if (group.id === "finance" && module.slug === "expenses") return false
          return true
        })

        const renderEmployeeSection = group.id === "people" && showEmployee
        const renderAttendanceSection = group.id === "people" && showAttendance
        const renderLeavesSection = group.id === "people" && showLeaves
        const renderOutletSection = group.id === "operations" && showOutlets
        const renderVisitsSection = group.id === "operations" && showVisits
        const renderInventorySection = group.id === "inventory" && showInventory
        const renderProductSection = group.id === "inventory" && showProduct
        const renderAccountsSection = group.id === "revenue" && showAccounts
        const renderLeadsSection = group.id === "revenue" && showLeads
        const renderOpportunitiesSection = group.id === "revenue" && showOpportunities
        const renderExpensesSection = group.id === "finance" && showExpenses
        const renderContactsSection = group.id === "revenue" && showContacts

        if (
          modules.length === 0 &&
          !renderEmployeeSection &&
          !renderAttendanceSection &&
          !renderLeavesSection &&
          !renderOutletSection &&
          !renderVisitsSection &&
          !renderInventorySection &&
          !renderProductSection &&
          !renderAccountsSection &&
          !renderLeadsSection &&
          !renderOpportunitiesSection &&
          !renderExpensesSection &&
          !renderContactsSection
        ) {
          return null
        }

        return (
          <div key={group.id}>
            <p className="px-2 pb-1.5 text-[10px] font-medium tracking-[0.14em] text-muted-foreground/75 uppercase">
              {group.label}
            </p>
            <ul className="space-y-px">
              {modules.map((module) => {
                const active =
                  pathname === `/${module.slug}` || pathname.startsWith(`/${module.slug}/`)
                const Icon = module.icon

                return (
                  <li key={module.slug}>
                    <Link
                      href={`/${module.slug}`}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex h-7 items-center gap-2 px-2 text-xs transition-colors",
                        active
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                      )}
                    >
                      <Icon
                        strokeWidth={1.75}
                        className={cn(
                          "size-3.5 shrink-0",
                          active
                            ? "text-primary"
                            : "text-muted-foreground/80 group-hover:text-foreground",
                        )}
                      />
                      <span className="truncate">{module.name}</span>
                    </Link>
                  </li>
                )
              })}

              {renderContactsSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setContactsOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <ContactIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Contacts</span>
                    <span className="ml-auto" />
                    {contactsOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {contactsOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/accounts/contacts"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/accounts/contacts")}
                        >
                          <span className="truncate">Contacts</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setContactsConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {contactsConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {contactsConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/contacts/sources"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/contacts/sources")}
                              >
                                <span className="truncate">Contact Sources</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {group.id === "people" && showEmployee ? (
                <li>
                  <Link
                    href="/employees/dashboard"
                    onClick={onNavigate}
                    className="group flex h-7 items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-foreground"
                    data-active={pathname === "/employees/dashboard" ? "" : undefined}
                  >
                    <LayoutDashboardIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Dashboard</span>
                  </Link>
                </li>
              ) : null}

              {renderEmployeeSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setEmployeeOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <UsersIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Employee</span>
                    <span className="ml-auto" />
                    {employeeOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {employeeOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/employees"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/employees")}
                        >
                          <span className="truncate">Employees</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/employees/chart"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/employees/chart")}
                        >
                          <span className="truncate">Org Chart</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setEmployeeConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {employeeConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {employeeConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/employees/departments"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/employees/departments")}
                              >
                                <span className="truncate">Departments</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/employees/positions"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/employees/positions")}
                              >
                                <span className="truncate">Positions</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/employees/employment-types"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/employees/employment-types")}
                              >
                                <span className="truncate">Employment Types</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/employees/shifts"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/employees/shifts")}
                              >
                                <span className="truncate">Shifts</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderAttendanceSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setAttendanceOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <ClockIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Attendance</span>
                    <span className="ml-auto" />
                    {attendanceOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {attendanceOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link href="/attendance" onClick={onNavigate} className={subItemClass(pathname === "/attendance")}>
                          <span className="truncate">Attendance Records</span>
                        </Link>
                      </li>
                      <li>
                        <Link href="/attendance/timesheet" onClick={onNavigate} className={subItemClass(pathname === "/attendance/timesheet")}>
                          <span className="truncate">Monthly Timesheet</span>
                        </Link>
                      </li>
                      <li>
                        <Link href="/attendance/schedules" onClick={onNavigate} className={subItemClass(pathname === "/attendance/schedules")}>
                          <span className="truncate">Work Schedules</span>
                        </Link>
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderLeavesSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setLeavesOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <CalendarDaysIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Leaves</span>
                    <span className="ml-auto" />
                    {leavesOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {leavesOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link href="/leaves" onClick={onNavigate} className={subItemClass(pathname === "/leaves")}>
                          <span className="truncate">Leaves</span>
                        </Link>
                      </li>
                      <li>
                        <Link href="/leaves/mine" onClick={onNavigate} className={subItemClass(pathname === "/leaves/mine")}>
                          <span className="truncate">My Leaves</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setLeavesConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {leavesConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {leavesConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link href="/leaves/types" onClick={onNavigate} className={nestedItemClass(pathname === "/leaves/types")}>
                                <span className="truncate">Leave Types</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderLeavesSection ? (
                <li>
                  <Link
                    href="/attendance/holidays"
                    onClick={onNavigate}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <CalendarDaysIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Holidays</span>
                  </Link>
                </li>
              ) : null}

              {renderAccountsSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setAccountsOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <Building2Icon className="size-3.5 shrink-0" />
                    <span className="truncate">Accounts</span>
                    <span className="ml-auto" />
                    {accountsOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {accountsOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/accounts"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/accounts")}
                        >
                          <span className="truncate">Accounts</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/accounts/account-groups"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/accounts/account-groups")}
                        >
                          <span className="truncate">Account Groups</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setAccountsConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {accountsConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {accountsConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/accounts/account-types"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/accounts/account-types")}
                              >
                                <span className="truncate">Account Type</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/accounts/sources"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/accounts/sources")}
                              >
                                <span className="truncate">Account Source</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderLeadsSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setLeadsOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <TargetIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Leads</span>
                    <span className="ml-auto" />
                    {leadsOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {leadsOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/leads"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/leads")}
                        >
                          <span className="truncate">Leads</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setLeadStagesConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {leadStagesConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {leadStagesConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/leads/stages"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/leads/stages")}
                              >
                                <span className="truncate">Lead Stages</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/leads/sources"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/leads/sources")}
                              >
                                <span className="truncate">Lead Sources</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderOpportunitiesSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setOpportunitiesOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <BadgeDollarSignIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Opportunities</span>
                    <span className="ml-auto" />
                    {opportunitiesOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {opportunitiesOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/opportunities"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/opportunities")}
                        >
                          <span className="truncate">Opportunities</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/opportunities/dashboard"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/opportunities/dashboard")}
                        >
                          <span className="truncate">Dashboard</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setOpportunityStagesOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {opportunityStagesOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {opportunityStagesOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/opportunities/stages"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/opportunities/stages")}
                              >
                                <span className="truncate">Opportunity Stages</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderExpensesSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setExpensesOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <WalletIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Expenses</span>
                    <span className="ml-auto" />
                    {expensesOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {expensesOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <button
                          type="button"
                          onClick={() => setExpenseConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {expenseConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {expenseConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/expenses/cash-advance-purposes"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/expenses/cash-advance-purposes")}
                              >
                                <span className="truncate">Cash Advance Purpose</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/expenses/bdf-areas"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/expenses/bdf-areas")}
                              >
                                <span className="truncate">BDF Area</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/expenses/bdf-categories"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/expenses/bdf-categories")}
                              >
                                <span className="truncate">BDF Category</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setBdfOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Business Development Fund</span>
                          <span className="ml-auto" />
                          {bdfOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {bdfOpen ? (
                          <ul className="space-y-px">
                            {[
                              ["bdf-items", "Items"],
                              ["bdf-reports", "Reports"],
                            ].map(([slug, label]) => (
                              <li key={slug}>
                                <Link
                                  href={`/expenses/${slug}`}
                                  onClick={onNavigate}
                                  className={nestedItemClass(pathname === `/expenses/${slug}`)}
                                >
                                  <span className="truncate">{label}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setFieldExpenseOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Field Expense</span>
                          <span className="ml-auto" />
                          {fieldExpenseOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {fieldExpenseOpen ? (
                          <ul className="space-y-px">
                            {[
                              ["expense-items", "Expense Items"],
                              ["expense-reports", "Expense Reports"],
                            ].map(([slug, label]) => (
                              <li key={slug}>
                                <Link
                                  href={`/expenses/${slug}`}
                                  onClick={onNavigate}
                                  className={nestedItemClass(pathname === `/expenses/${slug}`)}
                                >
                                  <span className="truncate">{label}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                      {[
                        ["cash-advances", "Cash Advance"],
                      ].map(([slug, label]) => (
                        <li key={slug}>
                          <Link
                            href={`/expenses/${slug}`}
                            onClick={onNavigate}
                            className={subItemClass(pathname === `/expenses/${slug}`)}
                          >
                            <span className="truncate">{label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {group.id === "operations" && showOutlets ? (
                <li>
                  <Link
                    href="/outlets/dashboard"
                    onClick={onNavigate}
                    className="group flex h-7 items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-foreground"
                    data-active={pathname === "/outlets/dashboard" ? "" : undefined}
                  >
                    <LayoutDashboardIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Dashboard</span>
                  </Link>
                </li>
              ) : null}

              {group.id === "operations" && allowed.has("tracking") ? (
                <li>
                  <Link
                    href="/tracking"
                    onClick={onNavigate}
                    className={cn(
                      "group flex h-7 items-center gap-2 px-2 text-xs transition-colors",
                      pathname === "/tracking" || pathname.startsWith("/tracking/")
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                    )}
                    aria-current={pathname === "/tracking" || pathname.startsWith("/tracking/") ? "page" : undefined}
                  >
                    <MapPinIcon
                      strokeWidth={1.75}
                      className={cn(
                        "size-3.5 shrink-0",
                        pathname === "/tracking" || pathname.startsWith("/tracking/")
                          ? "text-primary"
                          : "text-muted-foreground/80 group-hover:text-foreground",
                      )}
                    />
                    <span className="truncate">Tracking &amp; Maps</span>
                  </Link>
                </li>
              ) : null}

              {renderOutletSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setOutletOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <StoreIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Outlets</span>
                    <span className="ml-auto" />
                    {outletOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {outletOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/outlets"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/outlets")}
                        >
                          <span className="truncate">Outlets</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/outlets/assignment"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/outlets/assignment")}
                        >
                          <span className="truncate">Outlets Assignment</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setOutletConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {outletConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {outletConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/outlets/territories"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/outlets/territories")}
                              >
                                <span className="truncate">Territories</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/outlets/types"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/outlets/types")}
                              >
                                <span className="truncate">Outlet Types</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderVisitsSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setVisitsOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <MapPinIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Visits</span>
                    <span className="ml-auto" />
                    {visitsOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {visitsOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/visits"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/visits" || pathname.startsWith("/visits/plans"))}
                        >
                          <span className="truncate">Visit Plans</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/visits/details"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/visits/details")}
                        >
                          <span className="truncate">Visit Details</span>
                        </Link>
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderInventorySection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setInventoryOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <BoxesIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Inventory</span>
                    <span className="ml-auto" />
                    {inventoryOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {inventoryOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/inventory/dashboard"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/inventory/dashboard")}
                        >
                          <span className="truncate">Dashboard</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/inventory/warehouses"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/inventory/warehouses")}
                        >
                          <span className="truncate">Warehouses</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/inventory/stock-levels"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/inventory/stock-levels")}
                        >
                          <span className="truncate">Stock Levels</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/inventory/stock-movements"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/inventory/stock-movements")}
                        >
                          <span className="truncate">Stock Movements</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/inventory/stock-counts"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/inventory/stock-counts")}
                        >
                          <span className="truncate">Stock Counts</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/inventory/stock-count-lines"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/inventory/stock-count-lines")}
                        >
                          <span className="truncate">Stock Count Lines</span>
                        </Link>
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}

              {renderProductSection ? (
                <li>
                  <button
                    type="button"
                    onClick={() => setProductOpen((value) => !value)}
                    className="group flex h-7 w-full items-center gap-2 px-2 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                  >
                    <PackageIcon className="size-3.5 shrink-0" />
                    <span className="truncate">Product</span>
                    <span className="ml-auto" />
                    {productOpen ? (
                      <ChevronDownIcon className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRightIcon className="size-3.5 shrink-0" />
                    )}
                  </button>
                  {productOpen ? (
                    <ul className="space-y-px">
                      <li>
                        <Link
                          href="/products/dashboard"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/products/dashboard")}
                        >
                          <span className="truncate">Dashboard</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/products"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/products")}
                        >
                          <span className="truncate">Products</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/products/batches"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/products/batches")}
                        >
                          <span className="truncate">Batches</span>
                        </Link>
                      </li>
                      <li>
                        <Link
                          href="/products/price-lists"
                          onClick={onNavigate}
                          className={subItemClass(pathname === "/products/price-lists")}
                        >
                          <span className="truncate">Price Lists</span>
                        </Link>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setProductConfigOpen((value) => !value)}
                          className="group flex h-7 w-full items-center gap-2 px-2 pl-7 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground"
                        >
                          <span className="truncate">Configuration</span>
                          <span className="ml-auto" />
                          {productConfigOpen ? (
                            <ChevronDownIcon className="size-3.5 shrink-0" />
                          ) : (
                            <ChevronRightIcon className="size-3.5 shrink-0" />
                          )}
                        </button>
                        {productConfigOpen ? (
                          <ul className="space-y-px">
                            <li>
                              <Link
                                href="/products/categories"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/products/categories")}
                              >
                                <span className="truncate">Product Categories</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/products/brands"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/products/brands")}
                              >
                                <span className="truncate">Brands</span>
                              </Link>
                            </li>
                            <li>
                              <Link
                                href="/products/types"
                                onClick={onNavigate}
                                className={nestedItemClass(pathname === "/products/types")}
                              >
                                <span className="truncate">Product Types</span>
                              </Link>
                            </li>
                          </ul>
                        ) : null}
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : null}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}