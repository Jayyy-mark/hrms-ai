// Payroll money math — shared by generate + payslip edit routes.
// All amounts are integer MMK (kyat); no floats are ever stored.
// Overtime: hourly rate = round(baseSalary / 176) where 176 = 22 working days × 8 hours.
// Tax: 2% of max(0, base + allowances + bonus − deductions), rounded to nearest kyat.

export const STANDARD_MONTHLY_HOURS = 22 * 8;

export function hourlyRateFor(baseSalary: number): number {
  return Math.round(baseSalary / STANDARD_MONTHLY_HOURS);
}

export function overtimePayFor(baseSalary: number, overtimeHours: number): number {
  return Math.round(overtimeHours * hourlyRateFor(baseSalary));
}

export function taxFor(baseSalary: number, allowances: number, bonus: number, deductions: number): number {
  const taxable = Math.max(0, baseSalary + allowances + bonus - deductions);
  return Math.round(taxable * 0.02);
}

export function netPayFor(
  baseSalary: number,
  allowances: number,
  bonus: number,
  overtimePay: number,
  deductions: number,
  taxAmount: number
): number {
  return baseSalary + allowances + bonus + overtimePay - deductions - taxAmount;
}
