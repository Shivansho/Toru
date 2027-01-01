export {};
declare global {
  namespace Express {
    interface Request {
      userId?: string;
      collegeId?: string;
      adminId?: string;
      adminRole?: string;
    }
  }
}
