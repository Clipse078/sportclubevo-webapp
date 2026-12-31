// Use the existing Nodemailer declaration for the dedicated, actively patched billing package.
// Installed runtime and declaration compatibility are checked in exact integrated CI.
declare module "sce-billing-nodemailer" {
  const nodemailer: typeof import("nodemailer");
  export default nodemailer;
}
