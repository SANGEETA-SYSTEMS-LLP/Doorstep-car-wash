const upiPattern = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function parsePayoutDestination(body = {}, bankErrorMessage) {
  const { method = "bank", name } = body;

  if (method === "upi") {
    const { vpa } = body;
    if (Object.keys(body).some(key => !["method", "vpa"].includes(key)) || typeof vpa !== "string" || !upiPattern.test(vpa.trim())) {
      return { error: "Enter a valid UPI ID, such as name@bank." };
    }
    const address = vpa.trim();
    return {
      destination: { method: "upi", vpa: address },
      label: `UPI •••• @${address.split("@")[1]}`,
    };
  }

  const { accountNumber, ifsc } = body;
  if (method !== "bank" || Object.keys(body).some(key => !["method", "name", "accountNumber", "ifsc"].includes(key)) ||
      typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100 ||
      typeof accountNumber !== "string" || !/^\d{1,34}$/.test(accountNumber) ||
      typeof ifsc !== "string" || !ifscPattern.test(ifsc.trim().toUpperCase())) {
    return { error: bankErrorMessage };
  }

  const normalizedIfsc = ifsc.trim().toUpperCase();
  const normalizedName = name.trim();
  return {
    destination: { method: "bank", name: normalizedName, accountNumber, ifsc: normalizedIfsc },
    label: `Bank account •••• ${accountNumber.slice(-4)} (${normalizedIfsc})`,
  };
}
