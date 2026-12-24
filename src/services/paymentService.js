import apiclient from "./apiclient";
import { saleKeyConfig } from "../utils/saleKey";

export const calculatePayment = async (salesPaymentCalculationRequestDTO) => {
  const response = await apiclient.post(
    "/sales-payments/calculate",
    salesPaymentCalculationRequestDTO
  );
  return response.data;
};

export const addPayment = async (salesPaymentCreateDTO) => {
  const response = await apiclient.post("/sales-payments", salesPaymentCreateDTO);
  return response.data;
};

// POS preview is read-only; checkout commits invoice, stock and payment together.
export const previewPosPayment = async (request) => {
  const response = await apiclient.post("/orders/pos/payment-preview", request);
  return response.data;
};
export const checkoutPosPayment = async (request, saleKey) => {
  const response = await apiclient.post("/orders/pos/checkout", request, saleKeyConfig(saleKey));
  return response.data;
};