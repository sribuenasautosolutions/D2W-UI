import apiclient from "./apiclient";
import { saleKeyConfig } from "../utils/saleKey";

export const calculatePayment = async (salesPaymentCalculationRequestDTO) => {
  const response = await apiclient.post(
    "/sales-payments/calculate",
    salesPaymentCalculationRequestDTO
  );
  return response.data;
};

// paymentKey: one key per payment, so a retry after a lost reply does not record the money twice.
export const addPayment = async (salesPaymentCreateDTO, paymentKey) => {
  const response = await apiclient.post("/sales-payments", salesPaymentCreateDTO, saleKeyConfig(paymentKey));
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