export interface CalendarAbsence {
  date: string;
  employeeId: string;
  employeeName?: string;
  type: "vacation" | "sick";
}
