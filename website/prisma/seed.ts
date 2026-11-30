// Seed script: bun prisma/seed.ts (also called via bun run db:setup / bun run db:seed)
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  DEFAULT_ROLE_MODULES,
  emptyMatrix,
  serializeRolePermissions,
  viewOnlyModulePermissions,
} from "../src/lib/permissions";
import { yangonTodayMidnightUtc, yangonNow } from "../src/lib/yangon-time";

const db = new PrismaClient();

async function main() {
  console.log("🌱 Seeding HRMS database with comprehensive mock data (MySQL)...");

  // ── Settings defaults (only insert missing keys so custom branding stays intact) ──
  const settingDefaults: Record<string, string> = {
    siteName: "HRMS Pro",
    siteNameMy: "လုပ်သားစီမံခန့်ခွဲမှုစနစ်",
    smallLogoUrl: "/logo.svg",
    bigLogoUrl: "/logo.svg",
    loginBgUrl: "",
    faviconUrl: "/logo.svg",
    fontScale: "1",
    defaultTheme: "system",
    themePreset: "gold",
    customAccent: "",
    cornerRadius: "round",
    sidebarStyle: "light",
    defaultLang: "en",
    currency: "MMK",
    timezone: "Asia/Yangon",
    dateFormat: "DD/MM/YYYY",
    fiscalYearStart: "04-01",
    workStartTime: "09:00",
    workEndTime: "17:30",
    lateGraceMinutes: "15",
    workDaysPerWeek: "5",
    companyName: "Myanmar Technologies Co., Ltd",
    companyAddress: "No. 168, Pyay Road, Yangon, Myanmar",
    companyPhone: "+95 1 234 5678",
    companyEmail: "contact@hrms.local",
    companyNrc: "12/AHLANA(C)000001",
  };
  await db.setting.createMany({
    data: Object.entries(settingDefaults).map(([key, value]) => ({ key, value })),
    skipDuplicates: true,
  });

  // ── Companies (holding → subsidiaries) ──
  const holding = await db.company.upsert({
    where: { code: "MTG" },
    update: { parentId: null },
    create: {
      name: "MT Group Holding",
      nameMy: "အေအာရ်ဂရုပ်စု",
      code: "MTG",
      description: "Group holding company and corporate headquarters",
      parentId: null,
    },
  });

  const subCompanyDefs = [
    { name: "Myanmar Technologies Co., Ltd", nameMy: "မြန်မာနည်းပညာ ကုမ္ပဏီလီမိတက်", code: "MTC", description: "Software development, cloud infrastructure & IT services" },
    { name: "MT Digital Services", nameMy: "အေအာရ်ဒီဂျီတယ် ဝန်ဆောင်မှု", code: "MDS", description: "Consumer digital platforms, fintech & mobile apps" },
    { name: "MT Logistics", nameMy: "အေအာရ်ကုန်စည်ပို့ဆောင်ရေး", code: "MTL", description: "Supply chain, nationwide freight & last-mile distribution" },
  ];
  const subCompanies = await Promise.all(
    subCompanyDefs.map((c) =>
      db.company.upsert({
        where: { code: c.code },
        update: { parentId: holding.id },
        create: { ...c, parentId: holding.id },
      })
    )
  );

  const companies: Record<string, { id: string }> = { MTG: holding };
  for (const c of subCompanies) companies[c.code] = c;

  // ── Departments ──
  const topDeptDefs = [
    { name: "Executive Office", code: "EXE", description: "Company leadership, corporate governance and strategy", company: "MTG" },
    { name: "Human Resources", code: "HRD", description: "People operations, talent acquisition, payroll & culture", company: "MTG" },
    { name: "Engineering", code: "ENG", description: "Software engineering, DevOps, QA and architectural design", company: "MTC" },
    { name: "Finance & Accounting", code: "FIN", description: "Financial audits, taxation, accounts & payroll", company: "MTG" },
    { name: "Sales & Marketing", code: "SAL", description: "Enterprise sales, business growth and digital branding", company: "MTC" },
    { name: "Operations & Logistics", code: "OPS", description: "Fleet management, warehousing and customer care", company: "MTL" },
  ];
  const topDepts = await Promise.all(
    topDeptDefs.map((d) =>
      db.department.upsert({
        where: { code: d.code },
        update: { companyId: companies[d.company].id, parentId: null },
        create: {
          name: d.name,
          code: d.code,
          description: d.description,
          companyId: companies[d.company].id,
          parentId: null,
        },
      })
    )
  );

  const departments: Record<string, { id: string }> = {};
  for (const d of topDepts) departments[d.code] = d;

  const childDeptDefs = [
    { name: "Platform & Cloud Team", code: "ENG-PT", description: "Backend APIs, database clustering and AWS/GCP infrastructure", company: "MTC", parent: "ENG" },
    { name: "Mobile App Team", code: "ENG-MB", description: "Cross-platform iOS and Android applications", company: "MTC", parent: "ENG" },
    { name: "Quality Assurance Team", code: "ENG-QA", description: "Automated end-to-end testing and release certification", company: "MTC", parent: "ENG" },
    { name: "Customer Support & Dispatch", code: "OPS-CS", description: "24/7 hotline, incident ticketing and courier dispatch", company: "MTL", parent: "OPS" },
  ];
  const childDepts = await Promise.all(
    childDeptDefs.map((d) =>
      db.department.upsert({
        where: { code: d.code },
        update: { companyId: companies[d.company].id, parentId: departments[d.parent].id },
        create: {
          name: d.name,
          code: d.code,
          description: d.description,
          companyId: companies[d.company].id,
          parentId: departments[d.parent].id,
        },
      })
    )
  );
  for (const d of childDepts) departments[d.code] = d;

  // ── Positions ──
  const posDefs = [
    { title: "Chief Executive Officer", code: "CEO", level: 5, dept: "EXE" },
    { title: "HR Manager", code: "HRM", level: 4, dept: "HRD" },
    { title: "HR Specialist", code: "HRS", level: 2, dept: "HRD" },
    { title: "HR Executive", code: "HRE", level: 2, dept: "HRD" },
    { title: "Talent Recruiter", code: "REC", level: 2, dept: "HRD" },
    { title: "Engineering Manager", code: "EM", level: 4, dept: "ENG" },
    { title: "Product Manager", code: "PM", level: 4, dept: "ENG" },
    { title: "Senior Developer", code: "SDEV", level: 3, dept: "ENG" },
    { title: "Developer", code: "DEV", level: 2, dept: "ENG" },
    { title: "DevOps Engineer", code: "DEVOPS", level: 3, dept: "ENG" },
    { title: "QA Lead", code: "QAL", level: 3, dept: "ENG" },
    { title: "QA Engineer", code: "QA", level: 2, dept: "ENG" },
    { title: "UI/UX Designer", code: "UIUX", level: 2, dept: "ENG" },
    { title: "Finance Manager", code: "FM", level: 4, dept: "FIN" },
    { title: "Senior Accountant", code: "SACC", level: 3, dept: "FIN" },
    { title: "Accountant", code: "ACC", level: 2, dept: "FIN" },
    { title: "Junior Accountant", code: "JACC", level: 1, dept: "FIN" },
    { title: "Sales Manager", code: "SM", level: 4, dept: "SAL" },
    { title: "Sales Executive", code: "SE", level: 2, dept: "SAL" },
    { title: "Digital Marketing Specialist", code: "DMS", level: 2, dept: "SAL" },
    { title: "Content Creator", code: "CC", level: 1, dept: "SAL" },
    { title: "Operations Manager", code: "OM", level: 4, dept: "OPS" },
    { title: "Logistics Coordinator", code: "LC", level: 2, dept: "OPS" },
    { title: "Warehouse Supervisor", code: "WS", level: 2, dept: "OPS" },
    { title: "Customer Support Lead", code: "CSL", level: 3, dept: "OPS" },
    { title: "Customer Support Agent", code: "CSA", level: 1, dept: "OPS" },
    { title: "Operations Officer", code: "OO", level: 1, dept: "OPS" },
  ];

  const posRows = await Promise.all(
    posDefs.map((p) =>
      db.position.upsert({
        where: { code: p.code },
        update: { title: p.title, level: p.level, departmentId: departments[p.dept].id },
        create: { title: p.title, code: p.code, level: p.level, departmentId: departments[p.dept].id },
      })
    )
  );
  const positions: Record<string, { id: string }> = {};
  for (const p of posRows) positions[p.code] = p;

  // ── Leave Types & Shifts ──
  const leaveTypesData = [
    { name: "Casual Leave", nameMy: "အနားယူခွင့်", defaultDays: 10, isPaid: true, requiresDocument: false, color: "#8B008B" },
    { name: "Earned Leave", nameMy: "တစ်နှစ်စာခွင့်", defaultDays: 20, isPaid: true, requiresDocument: false, color: "#B24BB2" },
    { name: "Sick Leave", nameMy: "နာမကျန်းခွင့်", defaultDays: 10, isPaid: true, requiresDocument: true, color: "#55555F" },
    { name: "Maternity Leave", nameMy: "မီးဖွားခွင့်", defaultDays: 90, isPaid: true, requiresDocument: true, color: "#D9A6D9" },
    { name: "Paternity Leave", nameMy: "ဖခင်ခွင့်", defaultDays: 10, isPaid: true, requiresDocument: false, color: "#9AA0AB" },
    { name: "Unpaid Leave", nameMy: "လစာမဲ့ခွင့်", defaultDays: 30, isPaid: false, requiresDocument: false, color: "#77777F" },
  ];

  const [leaveTypeRows, shiftGeneral, shiftEarly] = await Promise.all([
    Promise.all(
      leaveTypesData.map((lt) =>
        db.leaveType.upsert({
          where: { name: lt.name },
          update: lt,
          create: lt,
        })
      )
    ),
    db.shift.upsert({
      where: { name: "General (09:00-17:30)" },
      update: {},
      create: { name: "General (09:00-17:30)", startTime: "09:00", endTime: "17:30", breakMinutes: 60, graceMinutes: 15, color: "#8B008B" },
    }),
    db.shift.upsert({
      where: { name: "Early (08:00-16:30)" },
      update: {},
      create: { name: "Early (08:00-16:30)", startTime: "08:00", endTime: "16:30", breakMinutes: 60, graceMinutes: 10, color: "#B24BB2" },
    }),
  ]);

  const leaveTypes: Record<string, { id: string }> = {};
  for (const lt of leaveTypeRows) leaveTypes[lt.name] = lt;

  // ── Employees (Expanded to 28 across departments) ──
  const yNow = yangonNow();
  const year = yNow.getFullYear();

  const employeesData = [
    { employeeNo: "EMP-0001", firstName: "Aung", lastName: "Kyaw", fullNameMy: "အောင်ကျော်", email: "aung.kyaw@hrms.local", dept: "EXE", pos: "CEO", salary: 5000000, joinYearsAgo: 8, gender: "MALE" },
    { employeeNo: "EMP-0002", firstName: "Su Su", lastName: "Hlaing", fullNameMy: "ဆူးဆူးလှိုင်", email: "su.su@hrms.local", dept: "HRD", pos: "HRM", salary: 2500000, joinYearsAgo: 6, gender: "FEMALE" },
    { employeeNo: "EMP-0003", firstName: "Kyaw", lastName: "Myint", fullNameMy: "ကျော်မြင့်", email: "kyaw.myint@hrms.local", dept: "ENG", pos: "EM", salary: 3200000, joinYearsAgo: 5, gender: "MALE" },
    { employeeNo: "EMP-0004", firstName: "Thiri", lastName: "Win", fullNameMy: "သီရိဝင်း", email: "thiri.win@hrms.local", dept: "ENG", pos: "SDEV", salary: 1800000, joinYearsAgo: 4, gender: "FEMALE" },
    { employeeNo: "EMP-0005", firstName: "Min", lastName: "Thu", fullNameMy: "မင်းသူ", email: "min.thu@hrms.local", dept: "ENG", pos: "DEV", salary: 1200000, joinYearsAgo: 2, gender: "MALE" },
    { employeeNo: "EMP-0006", firstName: "Yamin", lastName: "Aung", fullNameMy: "ရမင်းအောင်", email: "yamin.aung@hrms.local", dept: "FIN", pos: "FM", salary: 2200000, joinYearsAgo: 5, gender: "FEMALE" },
    { employeeNo: "EMP-0007", firstName: "Zaw", lastName: "Zaw", fullNameMy: "ဇော်ဇော်", email: "zaw.zaw@hrms.local", dept: "FIN", pos: "ACC", salary: 1000000, joinYearsAgo: 3, gender: "MALE" },
    { employeeNo: "EMP-0008", firstName: "Hnin", lastName: "Yu", fullNameMy: "နှင်းယု", email: "hnin.yu@hrms.local", dept: "SAL", pos: "SM", salary: 2000000, joinYearsAgo: 4, gender: "FEMALE" },
    { employeeNo: "EMP-0009", firstName: "Thet", lastName: "Naing", fullNameMy: "သက်နိုင်", email: "thet.naing@hrms.local", dept: "SAL", pos: "SE", salary: 900000, joinYearsAgo: 1, gender: "MALE" },
    { employeeNo: "EMP-0010", firstName: "Mya", lastName: "Mya", fullNameMy: "မြမြ", email: "mya.mya@hrms.local", dept: "OPS", pos: "OM", salary: 1900000, joinYearsAgo: 5, gender: "FEMALE" },
    // Expanded team members
    { employeeNo: "EMP-0011", firstName: "Khin Maung", lastName: "Win", fullNameMy: "ခင်မောင်ဝင်း", email: "khin.maung@hrms.local", dept: "ENG", pos: "PM", salary: 2800000, joinYearsAgo: 3, gender: "MALE" },
    { employeeNo: "EMP-0012", firstName: "Ei Phyu", lastName: "Zin", fullNameMy: "အိဖြူဇင်", email: "ei.phyu@hrms.local", dept: "ENG", pos: "UIUX", salary: 1500000, joinYearsAgo: 2, gender: "FEMALE" },
    { employeeNo: "EMP-0013", firstName: "Bo Bo", lastName: "Thet", fullNameMy: "ဘိုဘိုသက်", email: "bo.bo@hrms.local", dept: "ENG", pos: "QAL", salary: 1700000, joinYearsAgo: 3, gender: "MALE" },
    { employeeNo: "EMP-0014", firstName: "May Thu", lastName: "Kyaw", fullNameMy: "မေသူကျော်", email: "may.thu@hrms.local", dept: "ENG", pos: "QA", salary: 1100000, joinYearsAgo: 1, gender: "FEMALE" },
    { employeeNo: "EMP-0015", firstName: "Zayar", lastName: "Linn", fullNameMy: "ဇေယျာလင်း", email: "zayar.linn@hrms.local", dept: "ENG", pos: "DEVOPS", salary: 2100000, joinYearsAgo: 3, gender: "MALE" },
    { employeeNo: "EMP-0016", firstName: "Phyu Phyu", lastName: "Thaw", fullNameMy: "ဖြူဖြူသော်", email: "phyu.phyu@hrms.local", dept: "FIN", pos: "SACC", salary: 1500000, joinYearsAgo: 4, gender: "FEMALE" },
    { employeeNo: "EMP-0017", firstName: "Kaung", lastName: "Htet", fullNameMy: "ကောင်းထက်", email: "kaung.htet@hrms.local", dept: "FIN", pos: "JACC", salary: 750000, joinYearsAgo: 1, gender: "MALE" },
    { employeeNo: "EMP-0018", firstName: "Htet Htet", lastName: "Aung", fullNameMy: "ထက်ထက်အောင်", email: "htet.htet@hrms.local", dept: "HRD", pos: "HRE", salary: 1200000, joinYearsAgo: 2, gender: "FEMALE" },
    { employeeNo: "EMP-0019", firstName: "Nay Chi", lastName: "Oo", fullNameMy: "နေခြည်ဦး", email: "nay.chi@hrms.local", dept: "HRD", pos: "REC", salary: 1050000, joinYearsAgo: 1, gender: "FEMALE" },
    { employeeNo: "EMP-0020", firstName: "Hein Min", lastName: "Htet", fullNameMy: "ဟိန်းမင်းထက်", email: "hein.min@hrms.local", dept: "SAL", pos: "DMS", salary: 1350000, joinYearsAgo: 2, gender: "MALE" },
    { employeeNo: "EMP-0021", firstName: "Nwe Ni", lastName: "Win", fullNameMy: "နွယ်နီဝင်း", email: "nwe.ni@hrms.local", dept: "SAL", pos: "CC", salary: 950000, joinYearsAgo: 1, gender: "FEMALE" },
    { employeeNo: "EMP-0022", firstName: "Soe Moe", lastName: "Aung", fullNameMy: "စိုးမိုးအောင်", email: "soe.moe@hrms.local", dept: "OPS", pos: "LC", salary: 1150000, joinYearsAgo: 3, gender: "MALE" },
    { employeeNo: "EMP-0023", firstName: "Zin Mar", lastName: "Lwin", fullNameMy: "ဇင်မာလွင်", email: "zin.mar@hrms.local", dept: "OPS", pos: "WS", salary: 1300000, joinYearsAgo: 4, gender: "FEMALE" },
    { employeeNo: "EMP-0024", firstName: "Myo Min", lastName: "Zaw", fullNameMy: "မျိုးမင်းဇော်", email: "myo.min@hrms.local", dept: "OPS", pos: "CSL", salary: 1400000, joinYearsAgo: 3, gender: "MALE" },
    { employeeNo: "EMP-0025", firstName: "Moe Moe", lastName: "San", fullNameMy: "မိုးမိုးစန်း", email: "moe.moe@hrms.local", dept: "OPS", pos: "CSA", salary: 800000, joinYearsAgo: 1, gender: "FEMALE" },
    { employeeNo: "EMP-0026", firstName: "Kyaw Zin", lastName: "Htut", fullNameMy: "ကျော်ဇင်ထွဋ်", email: "kyaw.zin@hrms.local", dept: "ENG", pos: "DEV", salary: 1150000, joinYearsAgo: 1, gender: "MALE" },
    { employeeNo: "EMP-0027", firstName: "Shwe Yee", lastName: "Win", fullNameMy: "ရွှေရည်ဝင်း", email: "shwe.yee@hrms.local", dept: "SAL", pos: "SE", salary: 850000, joinYearsAgo: 1, gender: "FEMALE" },
    { employeeNo: "EMP-0028", firstName: "Tun Tun", lastName: "Naing", fullNameMy: "ထွန်းထွန်းနိုင်", email: "tun.tun@hrms.local", dept: "OPS", pos: "CSA", salary: 750000, joinYearsAgo: 1, gender: "MALE" },
  ];

  const employees: Record<string, { id: string; employeeNo: string }> = {};

  for (const e of employeesData) {
    const joinDate = new Date(Date.UTC(year - e.joinYearsAgo, (yNow.getMonth() + 2) % 12, 10));
    const emp = await db.employee.upsert({
      where: { employeeNo: e.employeeNo },
      update: {
        departmentId: departments[e.dept].id,
        positionId: positions[e.pos].id,
        baseSalary: e.salary,
      },
      create: {
        employeeNo: e.employeeNo,
        firstName: e.firstName,
        lastName: e.lastName,
        fullNameMy: e.fullNameMy,
        email: e.email,
        phone: `+959${Math.floor(200000000 + Math.random() * 799999999)}`,
        dateOfBirth: new Date(Date.UTC(1982 + Math.floor(Math.random() * 18), 3, 15)),
        gender: e.gender,
        maritalStatus: Math.random() > 0.4 ? "MARRIED" : "SINGLE",
        nationality: "Myanmar",
        nrcNo: `${Math.floor(1 + Math.random() * 14)}/KAMAYU(N)${Math.floor(100000 + Math.random() * 899999)}`,
        address: "No. 45, Insein Road, Yangon, Myanmar",
        joinDate,
        status: "ACTIVE",
        employmentType: "FULL_TIME",
        baseSalary: e.salary,
        departmentId: departments[e.dept].id,
        positionId: positions[e.pos].id,
      },
      select: { id: true, employeeNo: true },
    });
    employees[e.employeeNo] = emp;
  }

  // ── Hierarchy & Management Relations ──
  await Promise.all([
    // Department heads
    db.department.update({ where: { code: "EXE" }, data: { headId: employees["EMP-0001"].id } }),
    db.department.update({ where: { code: "HRD" }, data: { headId: employees["EMP-0002"].id } }),
    db.department.update({ where: { code: "ENG" }, data: { headId: employees["EMP-0003"].id } }),
    db.department.update({ where: { code: "FIN" }, data: { headId: employees["EMP-0006"].id } }),
    db.department.update({ where: { code: "SAL" }, data: { headId: employees["EMP-0008"].id } }),
    db.department.update({ where: { code: "OPS" }, data: { headId: employees["EMP-0010"].id } }),
    // Managers
    db.employee.update({ where: { employeeNo: "EMP-0002" }, data: { managerId: employees["EMP-0001"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0003" }, data: { managerId: employees["EMP-0001"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0006" }, data: { managerId: employees["EMP-0001"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0008" }, data: { managerId: employees["EMP-0001"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0010" }, data: { managerId: employees["EMP-0001"].id } }),
    // Engineering reports
    db.employee.update({ where: { employeeNo: "EMP-0004" }, data: { managerId: employees["EMP-0003"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0005" }, data: { managerId: employees["EMP-0003"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0011" }, data: { managerId: employees["EMP-0003"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0012" }, data: { managerId: employees["EMP-0011"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0013" }, data: { managerId: employees["EMP-0003"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0014" }, data: { managerId: employees["EMP-0013"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0015" }, data: { managerId: employees["EMP-0003"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0026" }, data: { managerId: employees["EMP-0004"].id } }),
    // Finance reports
    db.employee.update({ where: { employeeNo: "EMP-0007" }, data: { managerId: employees["EMP-0006"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0016" }, data: { managerId: employees["EMP-0006"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0017" }, data: { managerId: employees["EMP-0016"].id } }),
    // HR reports
    db.employee.update({ where: { employeeNo: "EMP-0018" }, data: { managerId: employees["EMP-0002"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0019" }, data: { managerId: employees["EMP-0002"].id } }),
    // Sales reports
    db.employee.update({ where: { employeeNo: "EMP-0009" }, data: { managerId: employees["EMP-0008"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0020" }, data: { managerId: employees["EMP-0008"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0021" }, data: { managerId: employees["EMP-0008"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0027" }, data: { managerId: employees["EMP-0008"].id } }),
    // Operations reports
    db.employee.update({ where: { employeeNo: "EMP-0022" }, data: { managerId: employees["EMP-0010"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0023" }, data: { managerId: employees["EMP-0010"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0024" }, data: { managerId: employees["EMP-0010"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0025" }, data: { managerId: employees["EMP-0024"].id } }),
    db.employee.update({ where: { employeeNo: "EMP-0028" }, data: { managerId: employees["EMP-0024"].id } }),
  ]);

  // ── Roles ──
  const roleDefs: Array<{ key: string; name: string; nameMy: string; description: string }> = [
    { key: "SUPER_ADMIN", name: "Super Admin", nameMy: "ပင်တိုင်စီမံခန့်ခွဲသူ", description: "Full access to every module and settings. Cannot be edited or deleted." },
    { key: "ADMIN", name: "Admin", nameMy: "စီမံခန့်ခွဲသူ", description: "Manages their company's people, attendance, payroll and more." },
    { key: "HR", name: "HR", nameMy: "လူ့စွမ်းအားအရင်းအမြစ်", description: "HR operations — employees, leave, recruitment, training." },
    { key: "MANAGER", name: "Manager", nameMy: "မန်နေဂျာ", description: "Team lead — view-only across team modules." },
    { key: "EMPLOYEE", name: "Employee", nameMy: "ဝန်ထမ်း", description: "Self-service — attendance, leave, documents, announcements." },
  ];
  await Promise.all(
    roleDefs.map((def) =>
      db.role.upsert({
        where: { key: def.key },
        update: {},
        create: {
          key: def.key,
          name: def.name,
          nameMy: def.nameMy,
          description: def.description,
          isSystem: true,
          permissions: serializeRolePermissions(DEFAULT_ROLE_MODULES[def.key] ?? emptyMatrix()),
        },
      })
    )
  );

  // ── Users ──
  const [superHash, adminHash, userHash, hrHash, empHash, finHash, mgrHash] = await Promise.all([
    bcrypt.hash("Super@123", 10),
    bcrypt.hash("Admin@123", 10),
    bcrypt.hash("User@123", 10),
    bcrypt.hash("Hr@123456", 10),
    bcrypt.hash("Emp@123456", 10),
    bcrypt.hash("Fin@123456", 10),
    bcrypt.hash("Mgr@123456", 10),
  ]);

  const defaultDemoUserPerms = JSON.stringify({ departments: viewOnlyModulePermissions() });

  await Promise.all([
    db.user.upsert({
      where: { email: "superadmin@hrms.local" },
      update: { passwordHash: superHash, role: "SUPER_ADMIN", employeeId: employees["EMP-0001"].id },
      create: { email: "superadmin@hrms.local", passwordHash: superHash, name: "Super Admin", role: "SUPER_ADMIN", employeeId: employees["EMP-0001"].id },
    }),
    db.user.upsert({
      where: { email: "admin@hrms.local" },
      update: { passwordHash: adminHash, role: "ADMIN", employeeId: employees["EMP-0008"].id },
      create: { email: "admin@hrms.local", passwordHash: adminHash, name: "System Admin", role: "ADMIN", employeeId: employees["EMP-0008"].id },
    }),
    db.user.upsert({
      where: { email: "user@hrms.local" },
      update: { passwordHash: userHash, role: "EMPLOYEE", employeeId: employees["EMP-0005"].id },
      create: { email: "user@hrms.local", passwordHash: userHash, name: "Min Thu", nameMy: "မင်းသူ", role: "EMPLOYEE", permissions: defaultDemoUserPerms, employeeId: employees["EMP-0005"].id },
    }),
    db.user.upsert({
      where: { email: "su.su@hrms.local" },
      update: { passwordHash: hrHash, employeeId: employees["EMP-0002"].id },
      create: { email: "su.su@hrms.local", passwordHash: hrHash, name: "Su Su Hlaing", nameMy: "ဆူးဆူးလှိုင်", role: "HR", employeeId: employees["EMP-0002"].id },
    }),
    db.user.upsert({
      where: { email: "kyaw.myint@hrms.local" },
      update: { passwordHash: mgrHash, employeeId: employees["EMP-0003"].id },
      create: { email: "kyaw.myint@hrms.local", passwordHash: mgrHash, name: "Kyaw Myint", nameMy: "ကျော်မြင့်", role: "MANAGER", employeeId: employees["EMP-0003"].id },
    }),
    db.user.upsert({
      where: { email: "thiri.win@hrms.local" },
      update: { passwordHash: empHash, employeeId: employees["EMP-0004"].id },
      create: { email: "thiri.win@hrms.local", passwordHash: empHash, name: "Thiri Win", nameMy: "သီရိဝင်း", role: "EMPLOYEE", employeeId: employees["EMP-0004"].id },
    }),
    db.user.upsert({
      where: { email: "yamin.aung@hrms.local" },
      update: { passwordHash: finHash, employeeId: employees["EMP-0006"].id },
      create: { email: "yamin.aung@hrms.local", passwordHash: finHash, name: "Yamin Aung", nameMy: "ရမင်းအောင်", role: "ADMIN", employeeId: employees["EMP-0006"].id },
    }),
    db.user.upsert({
      where: { email: "khin.maung@hrms.local" },
      update: { passwordHash: mgrHash, employeeId: employees["EMP-0011"].id },
      create: { email: "khin.maung@hrms.local", passwordHash: mgrHash, name: "Khin Maung Win", nameMy: "ခင်မောင်ဝင်း", role: "MANAGER", employeeId: employees["EMP-0011"].id },
    }),
    db.user.upsert({
      where: { email: "bo.bo@hrms.local" },
      update: { passwordHash: empHash, employeeId: employees["EMP-0013"].id },
      create: { email: "bo.bo@hrms.local", passwordHash: empHash, name: "Bo Bo Thet", nameMy: "ဘိုဘိုသက်", role: "EMPLOYEE", employeeId: employees["EMP-0013"].id },
    }),
    db.user.upsert({
      where: { email: "nay.chi@hrms.local" },
      update: { passwordHash: hrHash, employeeId: employees["EMP-0019"].id },
      create: { email: "nay.chi@hrms.local", passwordHash: hrHash, name: "Nay Chi Oo", nameMy: "နေခြည်ဦး", role: "HR", employeeId: employees["EMP-0019"].id },
    }),
  ]);

  // ── Leave Balances (All 28 employees) ──
  const leaveBalanceRows = Object.values(employees).flatMap((emp) =>
    leaveTypesData.map((lt) => ({
      employeeId: emp.id,
      leaveTypeId: leaveTypes[lt.name].id,
      year,
      entitledDays: lt.defaultDays,
      usedDays: Math.floor(Math.random() * 4),
    }))
  );
  await db.leaveBalance.createMany({
    data: leaveBalanceRows,
    skipDuplicates: true,
  });

  // ── Holidays (Myanmar Public Holidays) ──
  const YANGON_OFFSET_MS = 6.5 * 3600000;
  const yangonDayUtc = (y: number, monthIndex: number, day: number) =>
    new Date(Date.UTC(y, monthIndex, day) - YANGON_OFFSET_MS);

  const holidays = [
    { name: "Independence Day", nameMy: "လွတ်လပ်ရေးနေ့", date: yangonDayUtc(year, 0, 4) },
    { name: "Union Day", nameMy: "ပြည်ထောင်စုနေ့", date: yangonDayUtc(year, 1, 12) },
    { name: "Peasants' Day", nameMy: "တောင်သူလယ်သမားနေ့", date: yangonDayUtc(year, 2, 2) },
    { name: "Armed Forces Day", nameMy: "တပ်မတော်နေ့", date: yangonDayUtc(year, 2, 27) },
    { name: "Thingyan Water Festival (Day 1)", nameMy: "သင်္ကြန်အကြိုနေ့", date: yangonDayUtc(year, 3, 13) },
    { name: "Thingyan Water Festival (Day 2)", nameMy: "သင်္ကြန်အကျနေ့", date: yangonDayUtc(year, 3, 14) },
    { name: "Thingyan Water Festival (Day 3)", nameMy: "သင်္ကြန်အကြတ်နေ့", date: yangonDayUtc(year, 3, 15) },
    { name: "Thingyan Water Festival (Day 4)", nameMy: "သင်္ကြန်အတက်နေ့", date: yangonDayUtc(year, 3, 16) },
    { name: "Myanmar New Year Day", nameMy: "မြန်မာနှစ်ဆန်းတစ်ရက်နေ့", date: yangonDayUtc(year, 3, 17) },
    { name: "Labour Day", nameMy: "အလုပ်သမားနေ့", date: yangonDayUtc(year, 4, 1) },
    { name: "Full Moon of Kasone", nameMy: "ကဆုန်လပြည့်ဗုဒ္ဓနေ့", date: yangonDayUtc(year, 4, 11) },
    { name: "Martyrs' Day", nameMy: "အာဇာနည်နေ့", date: yangonDayUtc(year, 6, 19) },
    { name: "Full Moon of Waso", nameMy: "ဝါဆိုလပြည့်နေ့", date: yangonDayUtc(year, 6, 29) },
    { name: "Thadingyut Festival (Day 1)", nameMy: "သီတင်းကျွတ်အကြိုနေ့", date: yangonDayUtc(year, 9, 25) },
    { name: "Thadingyut Festival (Full Moon)", nameMy: "သီတင်းကျွတ်လပြည့်နေ့", date: yangonDayUtc(year, 9, 26) },
    { name: "Tazaungdaing Festival", nameMy: "တန်ဆောင်မုန်းလပြည့်နေ့", date: yangonDayUtc(year, 10, 24) },
    { name: "National Day", nameMy: "အမျိုးသားနေ့", date: yangonDayUtc(year, 11, 4) },
    { name: "Christmas Day", nameMy: "ခရစ်စမတ်နေ့", date: yangonDayUtc(year, 11, 25) },
  ];
  await db.holiday.createMany({ data: holidays, skipDuplicates: true });

  // ── Shift Assignments ──
  const todayYangonStart = yangonTodayMidnightUtc();
  const shiftAssignmentsData: Array<{ shiftId: string; employeeId: string; date: Date }> = [];
  for (let i = -7; i <= 7; i++) {
    const shiftDate = new Date(todayYangonStart.getTime() + i * 86400000);
    for (const [idx, emp] of Object.values(employees).entries()) {
      shiftAssignmentsData.push({
        shiftId: idx % 3 === 0 ? shiftEarly.id : shiftGeneral.id,
        employeeId: emp.id,
        date: shiftDate,
      });
    }
  }
  await db.shiftAssignment.createMany({
    data: shiftAssignmentsData,
    skipDuplicates: true,
  });

  // ── Sample Attendance: Last ~20 working days across all 28 employees ──
  const attendanceRows: Array<{
    employeeId: string;
    date: Date;
    checkIn: Date;
    checkOut: Date;
    status: string;
    workHours: number;
    overtimeHours: number;
    lateMinutes: number;
  }> = [];

  for (let i = 1; i <= 22; i++) {
    const dayUtc = new Date(todayYangonStart.getTime() - i * 86400000);
    const dow = new Date(dayUtc.getTime() + YANGON_OFFSET_MS).getUTCDay();
    if (dow === 0 || dow === 6) continue; // skip weekends

    for (const emp of Object.values(employees)) {
      const roll = Math.random();
      if (roll < 0.04) continue; // 4% occasional absence

      const late = roll > 0.84;
      const checkInH = late ? 9 : 8;
      const checkInM = late ? 18 + Math.floor(Math.random() * 35) : 35 + Math.floor(Math.random() * 22);
      const checkIn = new Date(dayUtc.getTime() + (checkInH * 60 + checkInM) * 60000);
      const checkOutM = 30 + Math.floor(Math.random() * 45);
      const checkOut = new Date(dayUtc.getTime() + (17 * 60 + checkOutM) * 60000);
      const workHours = (checkOut.getTime() - checkIn.getTime()) / 3600000 - 1;

      attendanceRows.push({
        employeeId: emp.id,
        date: dayUtc,
        checkIn,
        checkOut,
        status: late ? "LATE" : "PRESENT",
        workHours: Math.round(workHours * 10) / 10,
        overtimeHours: workHours > 8.5 ? Math.round((workHours - 8.5) * 10) / 10 : 0,
        lateMinutes: late ? checkInM - 15 : 0,
      });
    }
  }
  await db.attendance.createMany({
    data: attendanceRows,
    skipDuplicates: true,
  });

  // ── Leave Requests ──
  const mkDate = (offset: number) => new Date(todayYangonStart.getTime() + offset * 86400000);

  const sampleLeaveRequests = [
    {
      employeeId: employees["EMP-0005"].id,
      leaveTypeId: leaveTypes["Casual Leave"].id,
      startDate: mkDate(3),
      endDate: mkDate(4),
      days: 2,
      reason: "Family ceremony and personal errands in Mandalay",
      status: "PENDING",
    },
    {
      employeeId: employees["EMP-0009"].id,
      leaveTypeId: leaveTypes["Sick Leave"].id,
      startDate: mkDate(-2),
      endDate: mkDate(-2),
      days: 1,
      reason: "Seasonal flu and high fever. Doctor recommended bed rest.",
      status: "APPROVED",
      reviewedAt: mkDate(-1),
      reviewNote: "Approved. Take care and get well soon.",
    },
    {
      employeeId: employees["EMP-0004"].id,
      leaveTypeId: leaveTypes["Casual Leave"].id,
      startDate: mkDate(-6),
      endDate: mkDate(-5),
      days: 2,
      reason: "Personal urgent matter.",
      status: "APPROVED",
      reviewedAt: mkDate(-6),
      reviewNote: "Approved. Ensure mobile sync task is handed over to Min Thu.",
    },
    {
      employeeId: employees["EMP-0007"].id,
      leaveTypeId: leaveTypes["Unpaid Leave"].id,
      startDate: mkDate(-10),
      endDate: mkDate(-10),
      days: 1,
      reason: "Overseas passport renewal application appointment at Yangon Passport Office",
      status: "REJECTED",
      reviewedAt: mkDate(-11),
      reviewNote: "Month-end tax audit closing day — please reschedule to next week.",
    },
    {
      employeeId: employees["EMP-0012"].id,
      leaveTypeId: leaveTypes["Earned Leave"].id,
      startDate: mkDate(10),
      endDate: mkDate(14),
      days: 5,
      reason: "Annual vacation trip to Bagan with family",
      status: "PENDING",
    },
    {
      employeeId: employees["EMP-0014"].id,
      leaveTypeId: leaveTypes["Sick Leave"].id,
      startDate: mkDate(-4),
      endDate: mkDate(-3),
      days: 2,
      reason: "Food poisoning. Medical clinic certificate attached.",
      status: "APPROVED",
      reviewedAt: mkDate(-3),
      reviewNote: "Approved based on medical certificate.",
    },
    {
      employeeId: employees["EMP-0018"].id,
      leaveTypeId: leaveTypes["Casual Leave"].id,
      startDate: mkDate(1),
      endDate: mkDate(1),
      days: 1,
      reason: "Attending university graduation ceremony",
      status: "APPROVED",
      reviewedAt: mkDate(0),
      reviewNote: "Congratulations! Approved.",
    },
    {
      employeeId: employees["EMP-0020"].id,
      leaveTypeId: leaveTypes["Casual Leave"].id,
      startDate: mkDate(5),
      endDate: mkDate(6),
      days: 2,
      reason: "Moving into a new apartment",
      status: "PENDING",
    },
  ];

  await db.leaveRequest.createMany({
    data: sampleLeaveRequests,
    skipDuplicates: true,
  });

  // ── Employment History ──
  const employmentHistories = [
    {
      employeeId: employees["EMP-0004"].id,
      type: "PROMOTION",
      fromTitle: "Developer",
      toTitle: "Senior Developer",
      fromDept: "Engineering",
      toDept: "Engineering",
      fromSalary: 1300000,
      toSalary: 1800000,
      effectiveDate: new Date(Date.UTC(year - 1, 3, 1)),
      note: "Promoted to Senior Developer for outstanding contribution to the core platform.",
    },
    {
      employeeId: employees["EMP-0003"].id,
      type: "PROMOTION",
      fromTitle: "Lead Architect",
      toTitle: "Engineering Manager",
      fromDept: "Engineering",
      toDept: "Engineering",
      fromSalary: 2500000,
      toSalary: 3200000,
      effectiveDate: new Date(Date.UTC(year - 2, 0, 1)),
      note: "Promoted to oversee entire software engineering division.",
    },
    {
      employeeId: employees["EMP-0007"].id,
      type: "SALARY_CHANGE",
      fromTitle: "Accountant",
      toTitle: "Accountant",
      fromDept: "Finance & Accounting",
      toDept: "Finance & Accounting",
      fromSalary: 850000,
      toSalary: 1000000,
      effectiveDate: new Date(Date.UTC(year - 1, 6, 1)),
      note: "Annual performance salary adjustment.",
    },
  ];
  await db.employmentHistory.createMany({
    data: employmentHistories,
    skipDuplicates: true,
  });

  // ── Payroll Periods & Payroll Slips ──
  // Periods: 2026-09 (PAID), 2026-10 (PAID), 2026-11 (PROCESSING)
  const periodsData = [
    { name: "2026-09", startDate: new Date(Date.UTC(year, 8, 1)), endDate: new Date(Date.UTC(year, 8, 30)), status: "PAID" },
    { name: "2026-10", startDate: new Date(Date.UTC(year, 9, 1)), endDate: new Date(Date.UTC(year, 9, 31)), status: "PAID" },
    { name: "2026-11", startDate: new Date(Date.UTC(year, 10, 1)), endDate: new Date(Date.UTC(year, 10, 30)), status: "PROCESSING" },
  ];

  for (const p of periodsData) {
    const period = await db.payrollPeriod.upsert({
      where: { name: p.name },
      update: { status: p.status },
      create: p,
    });

    // Create payroll entries for each employee
    for (const [empNo, empObj] of Object.entries(employees)) {
      const empData = employeesData.find((e) => e.employeeNo === empNo);
      if (!empData) continue;

      const base = empData.salary;
      const transportAllowance = 50000;
      const mealAllowance = 45000;
      const allowances = transportAllowance + mealAllowance;
      const overtimeHours = empNo === "EMP-0005" || empNo === "EMP-0014" ? 12 : 0;
      const hourlyRate = Math.round(base / (22 * 8));
      const overtimePay = Math.round(overtimeHours * hourlyRate * 1.5);
      const bonus = p.name === "2026-10" && empNo === "EMP-0003" ? 300000 : 0;

      // SSB (Social Security Board Myanmar) is 2% capped at 6,000 MMK max
      const ssbDeduction = Math.min(6000, Math.round(base * 0.02));
      // Basic estimated income tax
      const taxable = Math.max(0, base - 400000);
      const taxAmount = Math.round(taxable * 0.05);
      const deductions = ssbDeduction + taxAmount;
      const netPay = base + allowances + overtimePay + bonus - deductions;

      const payrollRow = await db.payroll.upsert({
        where: {
          periodId_employeeId: {
            periodId: period.id,
            employeeId: empObj.id,
          },
        },
        update: {
          baseSalary: base,
          allowances,
          overtimePay,
          bonus,
          deductions,
          taxAmount,
          netPay,
          status: p.status === "PAID" ? "PAID" : "PENDING",
        },
        create: {
          periodId: period.id,
          employeeId: empObj.id,
          baseSalary: base,
          allowances,
          overtimePay,
          bonus,
          deductions,
          taxAmount,
          netPay,
          status: p.status === "PAID" ? "PAID" : "PENDING",
          paidAt: p.status === "PAID" ? new Date(p.endDate.getTime() + 86400000) : null,
          note: `Monthly payroll slip for ${p.name}`,
        },
      });

      // Payroll breakdown items
      await db.payrollItem.createMany({
        data: [
          { payrollId: payrollRow.id, type: "EARNING", label: "Basic Salary", amount: base, employeeRef: empObj.id },
          { payrollId: payrollRow.id, type: "ALLOWANCE", label: "Transportation Allowance", amount: transportAllowance, employeeRef: empObj.id },
          { payrollId: payrollRow.id, type: "ALLOWANCE", label: "Meal Allowance", amount: mealAllowance, employeeRef: empObj.id },
          ...(overtimePay > 0 ? [{ payrollId: payrollRow.id, type: "OVERTIME", label: `Overtime (${overtimeHours} hrs)`, amount: overtimePay, employeeRef: empObj.id }] : []),
          ...(bonus > 0 ? [{ payrollId: payrollRow.id, type: "BONUS", label: "Q3 Performance Bonus", amount: bonus, employeeRef: empObj.id }] : []),
          { payrollId: payrollRow.id, type: "DEDUCTION", label: "Social Security Board (SSB)", amount: ssbDeduction, employeeRef: empObj.id },
          { payrollId: payrollRow.id, type: "TAX", label: "Income Tax Withholding", amount: taxAmount, employeeRef: empObj.id },
        ],
        skipDuplicates: true,
      });
    }
  }

  // ── Recruitment (Job Openings, Candidates, Interviews, Activities) ──
  const jobOpeningsData = [
    {
      title: "Senior Full-Stack Engineer",
      departmentId: departments["ENG"].id,
      description: "We are seeking an experienced full-stack engineer proficient in Next.js, TypeScript, PostgreSQL, and scalable microservices.",
      requirements: "5+ years of software development experience. Strong knowledge of React, Node.js, REST & GraphQL APIs.",
      openings: 2,
      salaryMin: 1800000,
      salaryMax: 2600000,
      status: "OPEN",
      closingDate: mkDate(30),
    },
    {
      title: "Digital Marketing Specialist",
      departmentId: departments["SAL"].id,
      description: "Manage paid ads, social media presence, and brand engagement across Facebook, TikTok, and Google Ads.",
      requirements: "2+ years running high-ROI performance marketing campaigns in Myanmar.",
      openings: 1,
      salaryMin: 900000,
      salaryMax: 1400000,
      status: "OPEN",
      closingDate: mkDate(20),
    },
    {
      title: "Junior Accountant",
      departmentId: departments["FIN"].id,
      description: "Assist with general ledger maintenance, accounts payable, and bank reconciliations.",
      requirements: "B.Com or LCCI Level 3. Fresh graduates with high aptitude welcome.",
      openings: 1,
      salaryMin: 650000,
      salaryMax: 850000,
      status: "CLOSED",
      closingDate: mkDate(-15),
    },
    {
      title: "Customer Support Executive",
      departmentId: departments["OPS"].id,
      description: "Handling customer queries, troubleshooting basic issues, and logging dispatch requests.",
      requirements: "Excellent Burmese communication skills, pleasant phone etiquette, problem-solving mindset.",
      openings: 3,
      salaryMin: 650000,
      salaryMax: 900000,
      status: "OPEN",
      closingDate: mkDate(45),
    },
  ];

  for (const jo of jobOpeningsData) {
    const job = await db.jobOpening.create({
      data: jo,
    });

    if (jo.title.includes("Senior Full-Stack")) {
      const c1 = await db.candidate.create({
        data: {
          jobOpeningId: job.id,
          name: "Wai Yan Min",
          email: "waiyan.min@example.com",
          phone: "+959791234567",
          stage: "INTERVIEW",
          rating: 4,
          note: "Strong system design skills. Completed live coding test with high score.",
        },
      });
      const c2 = await db.candidate.create({
        data: {
          jobOpeningId: job.id,
          name: "Chit Ko Ko",
          email: "chit.koko@example.com",
          phone: "+959450987654",
          stage: "OFFER",
          rating: 5,
          note: "Exceptional candidate with Next.js & Kubernetes background. Offer letter dispatched.",
        },
      });

      await db.interview.createMany({
        data: [
          { candidateId: c1.id, round: 1, scheduledAt: mkDate(-3), mode: "ONLINE", interviewer: "Kyaw Myint", feedback: "Very solid grasp of React hooks and concurrency.", result: "PASSED" },
          { candidateId: c1.id, round: 2, scheduledAt: mkDate(2), mode: "ONSITE", interviewer: "Aung Kyaw", feedback: "Executive cultural fit round.", result: "PENDING" },
          { candidateId: c2.id, round: 1, scheduledAt: mkDate(-10), mode: "ONLINE", interviewer: "Kyaw Myint", feedback: "Strong technical knowledge.", result: "PASSED" },
          { candidateId: c2.id, round: 2, scheduledAt: mkDate(-5), mode: "ONSITE", interviewer: "Aung Kyaw", feedback: "Passed with distinction. Approved hire.", result: "PASSED" },
        ],
      });

      await db.recruitmentActivity.createMany({
        data: [
          { candidateId: c1.id, action: "STAGE_CHANGE", detail: "Moved from SCREENING to INTERVIEW" },
          { candidateId: c2.id, action: "STAGE_CHANGE", detail: "Moved from INTERVIEW to OFFER" },
        ],
      });
    } else if (jo.title.includes("Digital Marketing")) {
      await db.candidate.create({
        data: {
          jobOpeningId: job.id,
          name: "Thandar Soe",
          email: "thandar.soe@example.com",
          phone: "+959250112233",
          stage: "SCREENING",
          rating: 3,
          note: "Impressive portfolio of TikTok viral campaigns.",
        },
      });
    }
  }

  // ── Performance Reviews ──
  const performanceReviews = [
    {
      employeeId: employees["EMP-0004"].id,
      reviewerId: employees["EMP-0003"].id,
      period: "2026-H1",
      rating: 4.8,
      strengths: "Consistently delivers clean code ahead of sprint deadlines. Mentors junior developers.",
      improvements: "Can take more initiative in architectural RFC discussions.",
      goals: "Lead the upcoming mobile app revamp architecture.",
      status: "ACKNOWLEDGED",
    },
    {
      employeeId: employees["EMP-0005"].id,
      reviewerId: employees["EMP-0003"].id,
      period: "2026-H1",
      rating: 4.2,
      strengths: "Quick learner, enthusiastic attitude, reliable execution on bug fixes.",
      improvements: "Deepen understanding of relational database index optimization.",
      goals: "Complete AWS Cloud Practitioner certification.",
      status: "ACKNOWLEDGED",
    },
    {
      employeeId: employees["EMP-0007"].id,
      reviewerId: employees["EMP-0006"].id,
      period: "2026-H1",
      rating: 4.0,
      strengths: "Accurate ledger entry, never missed tax submission deadlines.",
      improvements: "Adopt automated spreadsheet macros to speed up reconciliation.",
      goals: "Automate month-end vendor invoice clearing workflow.",
      status: "SUBMITTED",
    },
    {
      employeeId: employees["EMP-0009"].id,
      reviewerId: employees["EMP-0008"].id,
      period: "2026-H1",
      rating: 4.5,
      strengths: "Achieved 120% of Q2 sales quota in enterprise software licenses.",
      improvements: "Enhance post-sales client onboarding follow-ups.",
      goals: "Sign 3 tier-1 logistics corporate clients.",
      status: "ACKNOWLEDGED",
    },
  ];
  await db.performanceReview.createMany({
    data: performanceReviews,
    skipDuplicates: true,
  });

  // ── Trainings & Enrollments ──
  const trainingsData = [
    {
      title: "Enterprise Cybersecurity & Data Privacy Workshop",
      titleMy: "လုပ်ငန်းခွင်ဆိုက်ဘာလုံခြုံရေးနှင့် အချက်အလက်ကာကွယ်ရေး အလုပ်ရုံဆွေးနွေးပွဲ",
      description: "Comprehensive training covering phishing prevention, password security, GDPR compliance, and endpoint protection.",
      startDate: mkDate(-20),
      endDate: mkDate(-18),
      location: "Training Room A / Zoom",
      capacity: 30,
      status: "COMPLETED",
    },
    {
      title: "Agile Scrum & Modern Engineering Practices",
      titleMy: "Agile Scrum စနစ်နှင့် ဆော့ဖ်ဝဲရေးဆွဲမှု ခေတ်မီနည်းပညာများ",
      description: "Sprint planning, user story estimation, CI/CD automated deployments, and peer code reviews.",
      startDate: mkDate(-10),
      endDate: mkDate(-8),
      location: "Engineering Lab 2",
      capacity: 25,
      status: "COMPLETED",
    },
    {
      title: "Myanmar Labor Law & Social Security Compliance",
      titleMy: "မြန်မာနိုင်ငံ အလုပ်သမားဥပဒေနှင့် လူမှုဖူလုံရေး လိုက်နာဆောင်ရွက်ချက်များ",
      description: "In-depth review of Myanmar overtime regulations, leave entitlements, employment contracts, and SSB reporting.",
      startDate: mkDate(5),
      endDate: mkDate(7),
      location: "Conference Hall 1",
      capacity: 35,
      status: "ONGOING",
    },
    {
      title: "High-Impact Leadership & People Management",
      titleMy: "ခေါင်းဆောင်မှုစွမ်းရည်နှင့် ဝန်ထမ်းစီမံခန့်ခွဲမှု အလုပ်ရုံဆွေးနွေးပွဲ",
      description: "Executive coaching on conflict resolution, empathetic leadership, and building high-trust teams.",
      startDate: mkDate(25),
      endDate: mkDate(27),
      location: "Novotel Yangon Max",
      capacity: 15,
      status: "PLANNED",
    },
  ];

  for (const t of trainingsData) {
    const training = await db.training.create({ data: t });

    // Enroll some employees
    if (t.title.includes("Cybersecurity")) {
      await db.trainingEnrollment.createMany({
        data: [
          { trainingId: training.id, employeeId: employees["EMP-0004"].id, status: "COMPLETED", score: 95, completedAt: mkDate(-18) },
          { trainingId: training.id, employeeId: employees["EMP-0005"].id, status: "COMPLETED", score: 88, completedAt: mkDate(-18) },
          { trainingId: training.id, employeeId: employees["EMP-0007"].id, status: "COMPLETED", score: 92, completedAt: mkDate(-18) },
          { trainingId: training.id, employeeId: employees["EMP-0009"].id, status: "COMPLETED", score: 90, completedAt: mkDate(-18) },
          { trainingId: training.id, employeeId: employees["EMP-0014"].id, status: "COMPLETED", score: 96, completedAt: mkDate(-18) },
          { trainingId: training.id, employeeId: employees["EMP-0026"].id, status: "COMPLETED", score: 85, completedAt: mkDate(-18) },
        ],
        skipDuplicates: true,
      });
    } else if (t.title.includes("Labor Law")) {
      await db.trainingEnrollment.createMany({
        data: [
          { trainingId: training.id, employeeId: employees["EMP-0002"].id, status: "ENROLLED" },
          { trainingId: training.id, employeeId: employees["EMP-0018"].id, status: "ENROLLED" },
          { trainingId: training.id, employeeId: employees["EMP-0019"].id, status: "ENROLLED" },
          { trainingId: training.id, employeeId: employees["EMP-0006"].id, status: "ENROLLED" },
        ],
        skipDuplicates: true,
      });
    }
  }

  // ── Assets & Assignments ──
  const assetsData = [
    { assetTag: "AST-0001", name: 'Apple MacBook Pro 14" M3 Pro', category: "ELECTRONICS", serialNo: "C02XYZ12345", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0002", name: 'Dell UltraSharp 27" 4K Monitor', category: "ELECTRONICS", serialNo: "DEL-897123", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0003", name: "Herman Miller Aeron Ergonomic Chair", category: "FURNITURE", serialNo: "HM-7721", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0004", name: "Toyota Hilux Revo Double Cab (2023)", category: "VEHICLE", subCategory: "CAR", capacity: 4, serialNo: "YGN-9K-4421", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0005", name: "Sony 4K Laser Conference Projector", category: "ELECTRONICS", serialNo: "SNY-PRJ-01", status: "AVAILABLE", condition: "GOOD" },
    { assetTag: "AST-0006", name: 'Lenovo ThinkPad T14s Gen 4', category: "ELECTRONICS", serialNo: "PF-3AB99", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0007", name: 'Apple MacBook Air 13" M2', category: "ELECTRONICS", serialNo: "C02AIR-987", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0008", name: 'Apple iPad Pro 11" with Apple Pencil', category: "ELECTRONICS", serialNo: "IPAD-9921", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0009", name: "Standing Motorized Desk (140x70)", category: "FURNITURE", serialNo: "DSK-009", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0010", name: "Cisco Catalyst 48-Port Switch", category: "ELECTRONICS", serialNo: "CSC-SW-48", status: "AVAILABLE", condition: "GOOD" },
    { assetTag: "AST-0011", name: 'Dell Latitude 5540 Laptop', category: "ELECTRONICS", serialNo: "DEL-LAT-55", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0012", name: "Toyota Probox Van (2020) — Courier Fleet", category: "VEHICLE", subCategory: "CAR", capacity: 4, serialNo: "YGN-3H-9812", status: "ASSIGNED", condition: "GOOD" },
    { assetTag: "AST-0013", name: "Honda Fit Shuttle (2021) — Office Pool", category: "VEHICLE", subCategory: "CAR", capacity: 4, serialNo: "YGN-5M-2104", status: "AVAILABLE", condition: "GOOD", purchasePrice: 38000000 },
    { assetTag: "AST-0014", name: "Honda Click 125i — Messenger Cycle", category: "VEHICLE", subCategory: "MOTORCYCLE", capacity: 1, serialNo: "YGN-45W-1180", status: "AVAILABLE", condition: "GOOD", purchasePrice: 3200000 },
    { assetTag: "AST-0015", name: "Yamaha FZ-S — Field Cycle", category: "VEHICLE", subCategory: "MOTORCYCLE", capacity: 1, serialNo: "YGN-72Y-3309", status: "AVAILABLE", condition: "GOOD", purchasePrice: 3600000 },
    { assetTag: "AST-0016", name: "Toyota Alphard Executive (2022) — VIP", category: "VEHICLE", subCategory: "CAR", capacity: 6, serialNo: "YGN-1A-8801", status: "AVAILABLE", condition: "NEW", purchasePrice: 125000000 },
    { assetTag: "AST-0017", name: "Suzuki Ertiga MPV (2021) — Team Transport", category: "VEHICLE", subCategory: "CAR", capacity: 7, serialNo: "YGN-7D-5519", status: "MAINTENANCE", condition: "FAIR", purchasePrice: 42000000, note: "Scheduled 40,000 km service." },
    { assetTag: "AST-0018", name: "Honda Wave 110i — Document Runner", category: "VEHICLE", subCategory: "MOTORCYCLE", capacity: 1, serialNo: "YGN-19W-7742", status: "ASSIGNED", condition: "GOOD", purchasePrice: 2100000 },
    { assetTag: "AST-0019", name: "Suzuki Smash 115 — Spare Cycle", category: "VEHICLE", subCategory: "MOTORCYCLE", capacity: 1, serialNo: "YGN-88K-2031", status: "MAINTENANCE", condition: "FAIR", purchasePrice: 1950000, note: "Brake pad replacement." },
    { assetTag: "AST-0020", name: "Canon EOS R6 Camera Kit", category: "ELECTRONICS", serialNo: "CAN-R6-0041", status: "AVAILABLE", condition: "NEW", purchasePrice: 4800000 },
    { assetTag: "AST-0021", name: "Starlink Mini Portable Kit", category: "ELECTRONICS", serialNo: "SLK-MN-908", status: "AVAILABLE", condition: "GOOD", purchasePrice: 1650000 },
    { assetTag: "AST-0022", name: "Epson EB-W51 Portable Projector", category: "ELECTRONICS", serialNo: "EPS-PRJ-51", status: "MAINTENANCE", condition: "FAIR", purchasePrice: 1400000, note: "Lamp replacement pending." },
  ];

  for (const a of assetsData) {
    const asset = await db.asset.upsert({
      where: { assetTag: a.assetTag },
      update: a,
      create: a,
    });

    // Link some assignments
    if (a.assetTag === "AST-0001") {
      await db.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: employees["EMP-0004"].id,
          assignedAt: mkDate(-300),
          conditionOut: "NEW",
          note: "Primary work machine for senior developer.",
        },
      });
    } else if (a.assetTag === "AST-0006") {
      await db.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: employees["EMP-0007"].id,
          assignedAt: mkDate(-200),
          conditionOut: "GOOD",
          note: "Finance audit laptop.",
        },
      });
    } else if (a.assetTag === "AST-0004") {
      await db.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: employees["EMP-0022"].id,
          assignedAt: mkDate(-150),
          conditionOut: "GOOD",
          note: "Field operations vehicle.",
        },
      });
    } else if (a.assetTag === "AST-0008") {
      await db.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: employees["EMP-0012"].id,
          assignedAt: mkDate(-120),
          conditionOut: "NEW",
          note: "UI/UX wireframing tablet.",
        },
      });
    }
  }

  // ── Sample Asset / Vehicle Requests ──
  const assetByTag = Object.fromEntries(
    (await db.asset.findMany({ select: { id: true, assetTag: true } })).map((a) => [a.assetTag, a.id])
  );
  const adminReviewer = await db.user.findFirst({
    where: { role: { in: ["SUPER_ADMIN", "ADMIN"] } },
    select: { id: true },
  });

  const sampleAssetRequests = [
    {
      requestNo: "REQ-0001",
      employeeId: employees["EMP-0004"].id,
      category: "VEHICLE",
      vehicleType: "CAR",
      requestDate: new Date(),
      startTime: "13:40",
      returnTime: "14:30",
      startLocation: "GTL",
      endLocation: "Lin သပြေကုန်း",
      passengers: 1,
      waitingTime: true,
      purpose: "ပစ္စည်းသွားယူရန်",
      status: "PENDING",
    },
    {
      requestNo: "REQ-0002",
      employeeId: employees["EMP-0009"].id,
      category: "VEHICLE",
      vehicleType: "MOTORCYCLE",
      requestDate: new Date(),
      startTime: "09:30",
      returnTime: "12:00",
      startLocation: "GTL Office",
      endLocation: "Sule Square / Bank",
      passengers: 1,
      waitingTime: false,
      purpose: "စာချုပ်နှင့် ဘဏ်စာရွက်စာတမ်း ပို့ဆောင်ရန်",
      status: "APPROVED",
      assignedAssetId: assetByTag["AST-0018"] ?? null,
      reviewedById: adminReviewer?.id ?? null,
      reviewedAt: mkDate(0),
      reviewNote: "Approved with Honda Wave 110i (YGN-19W-7742).",
    },
    {
      requestNo: "REQ-0003",
      employeeId: employees["EMP-0012"].id,
      category: "VEHICLE",
      vehicleType: "MOTORCYCLE",
      requestDate: new Date(),
      startTime: "15:00",
      returnTime: "16:30",
      startLocation: "GTL",
      endLocation: "Hledan Center",
      passengers: 1,
      waitingTime: true,
      purpose: "Client design sample delivery & sign-off",
      status: "PENDING",
    },
    {
      requestNo: "REQ-0004",
      employeeId: employees["EMP-0008"].id,
      category: "VEHICLE",
      vehicleType: "CAR",
      requestDate: mkDate(1),
      startTime: "10:00",
      returnTime: "17:00",
      startLocation: "GTL",
      endLocation: "Thilawa SEZ",
      passengers: 3,
      waitingTime: true,
      purpose: "Site survey & enterprise client meeting",
      status: "PENDING",
    },
    {
      requestNo: "REQ-0005",
      employeeId: employees["EMP-0010"].id,
      category: "VEHICLE",
      vehicleType: "CAR",
      requestDate: new Date(),
      startTime: "08:30",
      returnTime: "11:30",
      startLocation: "GTL Warehouse",
      endLocation: "Mingaladon Industrial Park",
      passengers: 2,
      waitingTime: false,
      purpose: "Hardware equipment delivery to partner site",
      status: "APPROVED",
      assignedAssetId: assetByTag["AST-0012"] ?? null,
      reviewedById: adminReviewer?.id ?? null,
      reviewedAt: mkDate(0),
      reviewNote: "Assigned Courier Van (AST-0012).",
    },
    {
      requestNo: "REQ-0006",
      employeeId: employees["EMP-0006"].id,
      category: "VEHICLE",
      vehicleType: "CAR",
      requestDate: mkDate(-1),
      startTime: "10:00",
      returnTime: "12:30",
      startLocation: "GTL",
      endLocation: "Myanmar Plaza",
      passengers: 2,
      waitingTime: true,
      purpose: "Audit document signing with external auditor",
      status: "RETURNED",
      assignedAssetId: assetByTag["AST-0013"] ?? null,
      reviewedById: adminReviewer?.id ?? null,
      reviewedAt: mkDate(-1),
      returnedAt: mkDate(-1),
      reviewNote: "Returned in good condition.",
    },
    {
      requestNo: "REQ-0007",
      employeeId: employees["EMP-0005"].id,
      category: "VEHICLE",
      vehicleType: "CAR",
      requestDate: mkDate(-2),
      startTime: "14:00",
      returnTime: "18:00",
      startLocation: "GTL",
      endLocation: "Thanlyin",
      passengers: 4,
      waitingTime: true,
      purpose: "Team field visit",
      status: "REJECTED",
      reviewedById: adminReviewer?.id ?? null,
      reviewedAt: mkDate(-2),
      reviewNote: "No cars available at requested time slot. Please reschedule.",
    },
    {
      requestNo: "REQ-0008",
      employeeId: employees["EMP-0013"].id,
      category: "ELECTRONICS",
      vehicleType: null,
      requestDate: new Date(),
      startTime: "13:00",
      returnTime: "17:00",
      startLocation: "HQ Floor 3",
      endLocation: "Meeting Room B",
      passengers: null,
      waitingTime: false,
      purpose: "Sony 4K projector needed for QA sprint demo",
      status: "PENDING",
    },
  ];

  for (const r of sampleAssetRequests) {
    await db.assetRequest.upsert({
      where: { requestNo: r.requestNo },
      update: r,
      create: r,
    });
  }

  // ── Document Files ──
  const documentFilesData = [
    {
      employeeId: employees["EMP-0004"].id,
      title: "Employment Contract — Thiri Win",
      category: "CONTRACT",
      fileUrl: "/documents/contracts/emp-0004-contract.pdf",
      fileType: "application/pdf",
      fileSize: 420000,
    },
    {
      employeeId: employees["EMP-0005"].id,
      title: "NRC Card Copy & Household Registration — Min Thu",
      category: "ID",
      fileUrl: "/documents/id/emp-0005-nrc.pdf",
      fileType: "application/pdf",
      fileSize: 280000,
    },
    {
      employeeId: employees["EMP-0003"].id,
      title: "AWS Certified Solutions Architect Certificate — Kyaw Myint",
      category: "CERTIFICATE",
      fileUrl: "/documents/certs/aws-architect-cert.pdf",
      fileType: "application/pdf",
      fileSize: 550000,
    },
    {
      employeeId: null,
      title: "GSI Corporate Employee Handbook & Leave Policy (2026-2027)",
      category: "POLICY",
      fileUrl: "/documents/policies/employee-handbook-2026.pdf",
      fileType: "application/pdf",
      fileSize: 1250000,
    },
  ];
  await db.documentFile.createMany({
    data: documentFilesData,
    skipDuplicates: true,
  });

  // ── Announcements & Notifications ──
  await Promise.all([
    db.announcement.createMany({
      data: [
        {
          title: "Welcome to HRMS Pro Enterprise",
          titleMy: "HRMS Pro စနစ်သစ်မှ နွေးထွေးစွာ ကြိုဆိုပါသည်",
          content: "Our unified Human Resource Management System is now officially active across all subsidiary branches. You can check attendance, view payslips, submit leave, and manage goals from any web or mobile device.",
          contentMy: "ကျွန်ုပ်တို့၏ စနစ်သစ်ကို ရုံးခွဲများအားလုံးတွင် အသုံးပြုနိုင်ပါပြီ။",
          isPinned: true,
        },
        {
          title: "Upcoming Myanmar New Year & Thingyan Holiday Notice",
          titleMy: "သင်္ကြန်ရုံးပိတ်ရက် အသိပေးချက်",
          content: "All corporate offices will be closed for the Thingyan Water Festival. Emergency operations staff should coordinate shift coverage with operations leads.",
          contentMy: "သင်္ကြန်ရုံးပိတ်ရက်အတွင်း အရေးပေါ်တာဝန်ကျဝန်ထမ်းများ ညှိနှိုင်းဆောင်ရွက်ပေးပါရန်။",
          isPinned: true,
        },
        {
          title: "Annual Health Screening & Wellness Week",
          titleMy: "နှစ်စဉ်ကျန်းမာရေးစစ်ဆေးမှု ရက်သတ္တပတ်",
          content: "Complimentary annual health checks will be conducted at Pun Hlaing Siloam Clinic from Nov 20 to Nov 24. Pre-registration is open in the HR portal.",
          contentMy: "အခမဲ့ နှစ်စဉ်ကျန်းမာရေးစစ်ဆေးမှုကို နိုဝင်ဘာလ ၂၀ ရက်မှ ၂၄ ရက်အတွင်း ပြုလုပ်ပါမည်။",
          isPinned: false,
        },
      ],
      skipDuplicates: true,
    }),
    db.notification.createMany({
      data: [
        {
          userId: (await db.user.findUnique({ where: { email: "user@hrms.local" }, select: { id: true } }))!.id,
          title: "October 2026 Payslip Ready",
          body: "Your salary slip for October 2026 has been generated and approved.",
          type: "SUCCESS",
          link: "/dashboard/payroll",
          isRead: false,
        },
        {
          userId: (await db.user.findUnique({ where: { email: "user@hrms.local" }, select: { id: true } }))!.id,
          title: "Cybersecurity Workshop Certificate",
          body: "Congratulations! You have completed the cybersecurity training with 88% score.",
          type: "INFO",
          link: "/dashboard/training",
          isRead: true,
        },
        {
          userId: (await db.user.findUnique({ where: { email: "kyaw.myint@hrms.local" }, select: { id: true } }))!.id,
          title: "Leave Request Pending Approval",
          body: "Min Thu has submitted a casual leave request for 2 days.",
          type: "WARNING",
          link: "/dashboard/leave",
          isRead: false,
        },
      ],
      skipDuplicates: true,
    }),
  ]);

  // ── Audit Logs ──
  await db.auditLog.createMany({
    data: [
      { userName: "Super Admin", action: "SYSTEM_INITIALIZE", entity: "System", detail: "HRMS enterprise database schema verified and seeded.", ip: "127.0.0.1" },
      { userName: "Su Su Hlaing", action: "CREATE", entity: "Employee", entityId: "EMP-0026", detail: "Registered new developer Kyaw Zin Htut.", ip: "192.168.1.10" },
      { userName: "Yamin Aung", action: "APPROVE", entity: "Payroll", detail: "Approved monthly payroll for October 2026.", ip: "192.168.1.15" },
      { userName: "Kyaw Myint", action: "APPROVE", entity: "LeaveRequest", detail: "Approved casual leave for Thiri Win.", ip: "192.168.1.20" },
    ],
    skipDuplicates: true,
  });

  console.log("✅ Comprehensive mock data seeded successfully!");
  console.log("─────────────────────────────────────────────────────────────────");
  console.log("📊 Summary of seeded records:");
  console.log(`   - Companies     : ${Object.keys(companies).length}`);
  console.log(`   - Departments   : ${Object.keys(departments).length}`);
  console.log(`   - Positions     : ${Object.keys(positions).length}`);
  console.log(`   - Employees     : ${Object.keys(employees).length} (EMP-0001 through EMP-0028)`);
  console.log(`   - Leave Types   : ${leaveTypesData.length}`);
  console.log(`   - Holidays      : ${holidays.length}`);
  console.log(`   - Shifts        : 2 (General, Early) with assignments`);
  console.log(`   - Attendance    : ${attendanceRows.length} recent clock-in/out records`);
  console.log(`   - Payroll       : 3 periods (2026-09, 2026-10, 2026-11) with line items`);
  console.log(`   - Recruitment   : 4 Job Openings, Candidates, Interviews & Activities`);
  console.log(`   - Performance   : 4 Detailed semi-annual employee reviews`);
  console.log(`   - Trainings     : 4 Training programs with employee enrollments`);
  console.log(`   - Assets        : 12 Assets with assigned employees`);
  console.log(`   - Documents     : 4 Official policy & contract files`);
  console.log(`   - Announcements : 3 Company-wide notices`);
  console.log("─────────────────────────────────────────────────────────────────");
  console.log("🔑 Demo credentials for login:");
  console.log("   - Super Admin : superadmin@hrms.local / Super@123");
  console.log("   - Admin (SAL) : admin@hrms.local      / Admin@123");
  console.log("   - HR Manager  : su.su@hrms.local      / Hr@123456");
  console.log("   - Eng Manager : kyaw.myint@hrms.local / Mgr@123456");
  console.log("   - Finance Mgr : yamin.aung@hrms.local / Fin@123456");
  console.log("   - Employee    : user@hrms.local       / User@123");
  console.log("   - Developer   : thiri.win@hrms.local  / Emp@123456");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
