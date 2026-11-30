// Full-database OpenSearch reindex script: bun run search:reindex
import { db } from "../src/lib/db";
import { bulkIndexSearchDocs, type IndexedSearchDoc } from "../src/lib/opensearch";

async function main() {
  console.log("🔎 Collecting HRMS entities for OpenSearch indexing...");
  const docs: IndexedSearchDoc[] = [];

  const [
    companies,
    departments,
    positions,
    employees,
    documents,
    assets,
    assetRequests,
    announcements,
    jobOpenings,
    candidates,
    trainings,
    payrollPeriods,
    shifts,
  ] = await Promise.all([
    db.company.findMany({ select: { id: true, name: true, nameMy: true, code: true, description: true, updatedAt: true } }),
    db.department.findMany({ select: { id: true, name: true, nameMy: true, code: true, description: true, companyId: true, updatedAt: true } }),
    db.position.findMany({
      select: { id: true, title: true, titleMy: true, code: true, departmentId: true, department: { select: { name: true, companyId: true } }, updatedAt: true },
    }),
    db.employee.findMany({
      where: { isDeleted: false },
      select: {
        id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true, email: true, phone: true,
        departmentId: true, department: { select: { name: true, companyId: true } }, position: { select: { title: true } }, updatedAt: true,
      },
    }),
    db.documentFile.findMany({
      where: { isDeleted: false },
      select: {
        id: true, title: true, category: true, companyId: true, departmentId: true, employeeId: true,
        employee: { select: { firstName: true, lastName: true, departmentId: true, department: { select: { companyId: true } } } }, updatedAt: true,
      },
    }),
    db.asset.findMany({ select: { id: true, assetTag: true, name: true, category: true, serialNo: true, status: true, companyId: true, updatedAt: true } }),
    db.assetRequest.findMany({
      select: {
        id: true, requestNo: true, purpose: true, category: true, status: true, companyId: true, employeeId: true,
        employee: { select: { firstName: true, lastName: true, departmentId: true, department: { select: { companyId: true } } } }, updatedAt: true,
      },
    }),
    db.announcement.findMany({ where: { isActive: true }, select: { id: true, title: true, titleMy: true, content: true, companyId: true, updatedAt: true } }),
    db.jobOpening.findMany({
      select: { id: true, title: true, description: true, status: true, departmentId: true, department: { select: { name: true, companyId: true } }, updatedAt: true },
    }),
    db.candidate.findMany({
      select: {
        id: true, name: true, email: true, stage: true,
        jobOpening: { select: { title: true, departmentId: true, department: { select: { companyId: true } } } }, updatedAt: true,
      },
    }),
    db.training.findMany({ select: { id: true, title: true, titleMy: true, description: true, status: true, companyId: true, updatedAt: true } }),
    db.payrollPeriod.findMany({ select: { id: true, name: true, status: true, companyId: true, updatedAt: true } }),
    db.shift.findMany({ select: { id: true, name: true, nameMy: true, startTime: true, endTime: true, companyId: true, updatedAt: true } }),
  ]);

  for (const c of companies) {
    docs.push({
      id: c.id, entity_type: "company", module_key: "companies", company_id: c.id, department_id: null, employee_id: null,
      title: c.name, title_my: c.nameMy, subtitle: c.code, body: c.description, href: "/dashboard/companies", updated_at: c.updatedAt.toISOString(),
    });
  }
  for (const d of departments) {
    docs.push({
      id: d.id, entity_type: "department", module_key: "departments", company_id: d.companyId, department_id: d.id, employee_id: null,
      title: d.name, title_my: d.nameMy, subtitle: d.code, body: d.description, href: "/dashboard/departments", updated_at: d.updatedAt.toISOString(),
    });
  }
  for (const p of positions) {
    docs.push({
      id: p.id, entity_type: "position", module_key: "positions", company_id: p.department?.companyId ?? null, department_id: p.departmentId, employee_id: null,
      title: p.title, title_my: p.titleMy, subtitle: [p.code, p.department?.name].filter(Boolean).join(" · "), href: "/dashboard/positions", updated_at: p.updatedAt.toISOString(),
    });
  }
  for (const e of employees) {
    docs.push({
      id: e.id, entity_type: "employee", module_key: "employees", company_id: e.department?.companyId ?? null, department_id: e.departmentId, employee_id: e.id,
      title: `${e.firstName} ${e.lastName}`.trim(), title_my: e.fullNameMy,
      subtitle: [e.employeeNo, e.position?.title, e.department?.name].filter(Boolean).join(" · "),
      body: [e.email, e.phone].filter(Boolean).join(" "), href: `/dashboard/employees/${e.id}`, updated_at: e.updatedAt.toISOString(),
    });
  }
  for (const doc of documents) {
    docs.push({
      id: doc.id, entity_type: "document", module_key: "documents",
      company_id: doc.companyId ?? doc.employee?.department?.companyId ?? null,
      department_id: doc.departmentId ?? doc.employee?.departmentId ?? null,
      employee_id: doc.employeeId,
      title: doc.title, subtitle: [doc.category, doc.employee ? `${doc.employee.firstName} ${doc.employee.lastName}` : null].filter(Boolean).join(" · "),
      href: "/dashboard/documents", updated_at: doc.updatedAt.toISOString(),
    });
  }
  for (const a of assets) {
    docs.push({
      id: a.id, entity_type: "asset", module_key: "assets", company_id: a.companyId, department_id: null, employee_id: null,
      title: a.name, subtitle: [a.assetTag, a.category, a.status].filter(Boolean).join(" · "), body: a.serialNo,
      href: "/dashboard/assets", updated_at: a.updatedAt.toISOString(),
    });
  }
  for (const r of assetRequests) {
    docs.push({
      id: r.id, entity_type: "asset_request", module_key: "assetRequests",
      company_id: r.companyId ?? r.employee.department?.companyId ?? null,
      department_id: r.employee.departmentId ?? null, employee_id: r.employeeId,
      title: `${r.requestNo} — ${r.purpose.slice(0, 60)}`, subtitle: [r.category, r.status].join(" · "), body: r.purpose,
      href: "/dashboard/asset-requests", updated_at: r.updatedAt.toISOString(),
    });
  }
  for (const an of announcements) {
    docs.push({
      id: an.id, entity_type: "announcement", module_key: "announcements", company_id: an.companyId, department_id: null, employee_id: null,
      title: an.title, title_my: an.titleMy, subtitle: "Announcement", body: an.content, href: "/dashboard/announcements", updated_at: an.updatedAt.toISOString(),
    });
  }
  for (const j of jobOpenings) {
    docs.push({
      id: j.id, entity_type: "job_opening", module_key: "recruitment", company_id: j.department?.companyId ?? null, department_id: j.departmentId, employee_id: null,
      title: j.title, subtitle: [j.department?.name, j.status].filter(Boolean).join(" · "), body: j.description,
      href: "/dashboard/recruitment", updated_at: j.updatedAt.toISOString(),
    });
  }
  for (const c of candidates) {
    docs.push({
      id: c.id, entity_type: "candidate", module_key: "recruitment", company_id: c.jobOpening.department?.companyId ?? null, department_id: c.jobOpening.departmentId, employee_id: null,
      title: c.name, subtitle: [c.jobOpening.title, c.stage].filter(Boolean).join(" · "), body: c.email,
      href: "/dashboard/recruitment", updated_at: c.updatedAt.toISOString(),
    });
  }
  for (const tr of trainings) {
    docs.push({
      id: tr.id, entity_type: "training", module_key: "training", company_id: tr.companyId, department_id: null, employee_id: null,
      title: tr.title, title_my: tr.titleMy, subtitle: tr.status, body: tr.description, href: "/dashboard/training", updated_at: tr.updatedAt.toISOString(),
    });
  }
  for (const pp of payrollPeriods) {
    docs.push({
      id: pp.id, entity_type: "payroll_period", module_key: "payroll", company_id: pp.companyId, department_id: null, employee_id: null,
      title: `Payroll ${pp.name}`, subtitle: pp.status, href: "/dashboard/payroll", updated_at: pp.updatedAt.toISOString(),
    });
  }
  for (const s of shifts) {
    docs.push({
      id: s.id, entity_type: "shift", module_key: "shifts", company_id: s.companyId, department_id: null, employee_id: null,
      title: s.name, title_my: s.nameMy, subtitle: `${s.startTime} – ${s.endTime}`, href: "/dashboard/shifts", updated_at: s.updatedAt.toISOString(),
    });
  }

  const res = await bulkIndexSearchDocs(docs);
  if (res.ok) {
    console.log(`✅ Indexed ${res.count} HRMS documents into OpenSearch.`);
  } else {
    console.error("❌ Failed to index into OpenSearch. Ensure OPENSEARCH_URL is configured and running.");
    process.exit(1);
  }
  await db.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
