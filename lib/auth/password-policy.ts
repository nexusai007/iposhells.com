export const MIN_CUSTOMER_PASSWORD_LENGTH = 10;

export function validateCustomerPassword(password: string): string | null {
  if (password.length < MIN_CUSTOMER_PASSWORD_LENGTH) {
    return "Use at least 10 characters.";
  }
  if (!/[a-z]/.test(password)) {
    return "Include at least one lowercase letter.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Include at least one uppercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Include at least one number.";
  }
  if (!/[^A-Za-z0-9\\s]/.test(password)) {
    return "Include at least one symbol.";
  }
  return null;
}
