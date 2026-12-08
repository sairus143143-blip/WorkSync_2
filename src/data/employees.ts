import type { EmploymentStatus } from '../types/employees';

interface LegacyEmployeeFixture {
  id: string;
  userId: string;
  employeeNumber: string;
  firstName: string;
  middleName: string;
  lastName: string;
  phone: string;
  address: string;
  positionId: string;
  dateHired: string;
  employmentStatus: EmploymentStatus;
  avatar: string | null;
}

/** Unused legacy records retained for historical local fixtures; employee features use Supabase. */
export const employees: LegacyEmployeeFixture[] = [
{ id: 'EMP-001', userId: 'USR-002', employeeNumber: 'EMP-2026-001', firstName: 'Juan', middleName: 'Santiago', lastName: 'Dela Cruz', phone: '09171234567', address: 'Butuan City, Agusan del Norte', positionId: 'POS-IT-001', dateHired: '2026-01-15', employmentStatus: 'active', avatar: null },
{ id: 'EMP-002', userId: 'USR-003', employeeNumber: 'EMP-2026-002', firstName: 'Maria', middleName: 'Lopez', lastName: 'Santos', phone: '09182345678', address: 'Cagayan de Oro City', positionId: 'POS-HR-001', dateHired: '2026-02-10', employmentStatus: 'active', avatar: null },
{ id: 'EMP-003', userId: 'USR-004', employeeNumber: 'EMP-2026-003', firstName: 'Pedro', middleName: '', lastName: 'Garcia', phone: '09193456789', address: 'Davao City', positionId: 'POS-FIN-001', dateHired: '2026-03-05', employmentStatus: 'active', avatar: null },
{ id: 'EMP-004', userId: 'USR-005', employeeNumber: 'EMP-2026-004', firstName: 'Anna', middleName: 'Cruz', lastName: 'Reyes', phone: '09204567890', address: 'Butuan City, Agusan del Norte', positionId: 'POS-MKT-001', dateHired: '2026-04-12', employmentStatus: 'on_leave', avatar: null },
{ id: 'EMP-005', userId: 'USR-006', employeeNumber: 'EMP-2026-005', firstName: 'Carlo', middleName: 'Reyes', lastName: 'Mendoza', phone: '09215678901', address: 'Surigao City', positionId: 'POS-MKT-003', dateHired: '2026-05-20', employmentStatus: 'active', avatar: null },
{ id: 'EMP-006', userId: 'USR-007', employeeNumber: 'EMP-2026-006', firstName: 'Liza', middleName: '', lastName: 'Ramos', phone: '09226789012', address: 'Butuan City, Agusan del Norte', positionId: 'POS-ADMIN-001', dateHired: '2026-06-02', employmentStatus: 'active', avatar: null },
{ id: 'EMP-007', userId: 'USR-008', employeeNumber: 'EMP-2026-007', firstName: 'Jose', middleName: 'Ramirez', lastName: 'Bautista', phone: '09237890123', address: 'Iligan City', positionId: 'POS-OPS-001', dateHired: '2026-06-15', employmentStatus: 'on_leave', avatar: null },
{ id: 'EMP-008', userId: 'USR-009', employeeNumber: 'EMP-2026-008', firstName: 'Kristine', middleName: 'Mae', lastName: 'Villanueva', phone: '09248901234', address: 'Cebu City', positionId: 'POS-IT-003', dateHired: '2026-07-01', employmentStatus: 'active', avatar: null },
{ id: 'EMP-009', userId: 'USR-010', employeeNumber: 'EMP-2026-009', firstName: 'Mark', middleName: '', lastName: 'Aquino', phone: '09259012345', address: 'General Santos City', positionId: 'POS-OPS-002', dateHired: '2026-03-28', employmentStatus: 'inactive', avatar: null },
{ id: 'EMP-010', userId: 'USR-011', employeeNumber: 'EMP-2026-010', firstName: 'Patricia', middleName: 'Tan', lastName: 'Lim', phone: '09260123456', address: 'Butuan City, Agusan del Norte', positionId: 'POS-HR-002', dateHired: '2026-08-11', employmentStatus: 'active', avatar: null },
{ id: 'EMP-011', userId: 'USR-012', employeeNumber: 'EMP-2026-011', firstName: 'Miguel', middleName: 'Angelo', lastName: 'Torres', phone: '09271234560', address: 'Cagayan de Oro City', positionId: 'POS-IT-001', dateHired: '2026-08-25', employmentStatus: 'active', avatar: null },
{ id: 'EMP-012', userId: 'USR-013', employeeNumber: 'EMP-2026-012', firstName: 'Rosa', middleName: '', lastName: 'Navarro', phone: '09282345670', address: 'Tandag City', positionId: 'POS-FIN-003', dateHired: '2026-01-20', employmentStatus: 'inactive', avatar: null },
{ id: 'EMP-013', userId: 'USR-014', employeeNumber: 'EMP-2026-013', firstName: 'Ramon', middleName: 'Diaz', lastName: 'Castillo', phone: '09293456780', address: 'Butuan City, Agusan del Norte', positionId: 'POS-ADMIN-001', dateHired: '2026-09-22', employmentStatus: 'active', avatar: null },
{ id: 'EMP-014', userId: 'USR-015', employeeNumber: 'EMP-2026-014', firstName: 'Daniel', middleName: 'Perez', lastName: 'Flores', phone: '09301234567', address: 'Butuan City, Agusan del Norte', positionId: 'POS-IT-002', dateHired: '2026-02-23', employmentStatus: 'active', avatar: null },
{ id: 'EMP-015', userId: 'USR-016', employeeNumber: 'EMP-2026-015', firstName: 'Grace', middleName: '', lastName: 'Mercado', phone: '09312345678', address: 'Davao City', positionId: 'POS-FIN-002', dateHired: '2026-05-04', employmentStatus: 'active', avatar: null }];