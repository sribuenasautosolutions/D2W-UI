import { createContext, useCallback, useContext, useMemo, useState, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { isSaleDone, markSaleDone, newSaleKey } from "../../utils/saleKey";

const CartContext = createContext();
const sameLine = (item, inventoryId, batchId) =>
  item.inventoryId === inventoryId && item.batchId === batchId;
const stockLimit = (item) => {
  const values = [item.availableQuantity, item.inventoryStock, item.stock]
    .filter((value) => value !== null && value !== undefined && value !== "")
    .map(Number).filter((value) => Number.isFinite(value) && value >= 0);
  return values.length ? Math.min(...values) : null;
};

const storeSaleKey = (key) => {
  if (key) localStorage.setItem("cartSaleKey", key);
  else localStorage.removeItem("cartSaleKey");
};
// Reads the saved cart together with its key, so every tab that opens this cart gets the same key.
const loadCart = () => {
  let items = [];
  try {
    const saved = JSON.parse(localStorage.getItem("cartItems") || "[]");
    if (Array.isArray(saved)) items = saved;
  } catch { /* unreadable cart: start empty */ }
  if (items.length === 0) return { items, saleKey: null };
  let saleKey = localStorage.getItem("cartSaleKey");
  if (isSaleDone(saleKey)) return { items: [], saleKey: null };
  if (!saleKey) storeSaleKey(saleKey = newSaleKey());
  return { items, saleKey };
};

export const CartProvider = ({ children }) => {
  const [initial] = useState(loadCart);
  const [cartItems, setCartItems] = useState(initial.items);
  const cartRef = useRef(cartItems);
  // One key per bill: made with the first item, saved next to the cart, dropped when the cart is
  // emptied. A tab keeps the key of the cart it shows, even after another tab finishes that sale.
  const saleKeyRef = useRef(initial.saleKey);
  const getSaleKey = useCallback(() => {
    if (!saleKeyRef.current) storeSaleKey(saleKeyRef.current = newSaleKey());
    return saleKeyRef.current;
  }, []);
  const commit = (items) => {
    if (items.length === 0) saleKeyRef.current = null;
    else if (!saleKeyRef.current) saleKeyRef.current = newSaleKey();
    cartRef.current = items;
    setCartItems(items);
  };
  // Set when another tab sold this cart: the saved cart may already be that tab's next bill.
  const keepSavedCart = useRef(false);
  const [soldElsewhere, setSoldElsewhere] = useState(0);
  const closeIfSold = useCallback(() => {
    const saleKey = saleKeyRef.current;
    if (!isSaleDone(saleKey)) return false;
    keepSavedCart.current = localStorage.getItem("cartSaleKey") !== saleKey;
    commit([]);
    setSoldElsewhere((count) => count + 1);
    toast.error("This sale was already completed in another tab, so this cart was cleared. Start a new sale.", { id: "sold-elsewhere", duration: 8000 });
    return true;
  }, []);
  useEffect(() => {
    // Focus covers a tab that was asleep when the other tab finished.
    window.addEventListener("storage", closeIfSold);
    window.addEventListener("focus", closeIfSold);
    return () => {
      window.removeEventListener("storage", closeIfSold);
      window.removeEventListener("focus", closeIfSold);
    };
  }, [closeIfSold]);
  // Call when the sale of a cart is saved: the other tabs showing that cart drop it.
  const completeSale = useCallback((saleKey) => {
    const mine = saleKeyRef.current === saleKey;
    if (mine) commit([]);
    markSaleDone(saleKey);
  }, []);
  useEffect(() => {
    if (keepSavedCart.current) {
      keepSavedCart.current = false;
      return;
    }
    storeSaleKey(saleKeyRef.current);
    localStorage.setItem("cartItems", JSON.stringify(cartItems));
  }, [cartItems]);

  const canIncrease = useCallback((item, nextQuantity, items = cartRef.current) => {
    const limit = stockLimit(item);
    const inventoryLimit = Number(item.inventoryStock);
    const hasLine = items.some((line) => sameLine(line, item.inventoryId, item.batchId));
    const total = (hasLine ? 0 : nextQuantity) + items.filter((line) => line.inventoryId === item.inventoryId)
      .reduce((sum, line) => sum + (sameLine(line, item.inventoryId, item.batchId) ? nextQuantity : Number(line.quantity)), 0);
    if ((limit !== null && nextQuantity > limit) ||
        (item.inventoryStock != null && Number.isFinite(inventoryLimit) && total > inventoryLimit)) {
      window.alert("Only " + (limit ?? inventoryLimit) + " available for " + (item.itemName || item.productName || "this product") + ". Quantity was not increased.");
      return false;
    }
    return true;
  }, []);
  const increaseQuantity = useCallback((inventoryId, batchId) => {
    const items = cartRef.current;
    const item = items.find((line) => sameLine(line, inventoryId, batchId));
    if (!item || !canIncrease(item, Number(item.quantity) + 1)) return false;
    commit(items.map((line) => sameLine(line, inventoryId, batchId) ? { ...line, quantity: Number(line.quantity) + 1 } : line));
    return true;
  }, [canIncrease]);
  const addToCart = useCallback((product) => {
    const items = cartRef.current;
    const existing = items.find((line) => sameLine(line, product.inventoryId, product.batchId));
    const item = { ...existing, ...product, inventoryStock: product.inventoryStock ?? product.quantity,
      quantity: existing ? Number(existing.quantity) : 0 };
    const nextQuantity = item.quantity + 1;
    if (!canIncrease(item, nextQuantity)) return false;
    if (existing) commit(items.map((line) => sameLine(line, item.inventoryId, item.batchId) ? { ...item, quantity: nextQuantity } : line));
    else commit([...items, { ...item, quantity: 1, itemDiscount: product.discountPercentage || 0,
      gstPercentage: product.gstPercentage || 0, hsnCode: product.hsnCode || product.hsncode || "" }]);
    return true;
  }, [canIncrease]);
  const decreaseQuantity = useCallback((inventoryId, batchId) => commit(cartRef.current.map((item) =>
    sameLine(item, inventoryId, batchId) ? { ...item, quantity: Math.max(1, Number(item.quantity) - 1) } : item)), []);
  const removeFromCart = useCallback((inventoryId, batchId) => commit(cartRef.current.filter((item) => !sameLine(item, inventoryId, batchId))), []);
  const clearCart = useCallback(() => commit([]), []);
  const replaceCart = useCallback((items, saleKey) => {
    saleKeyRef.current = saleKey || null;
    commit(Array.isArray(items) ? items : []);
  }, []);
  const updateDiscount = useCallback((inventoryId, batchId, discount) => commit(cartRef.current.map((item) =>
    sameLine(item, inventoryId, batchId) ? { ...item, itemDiscount: Number(discount) } : item)), []);

  const value = useMemo(() => ({
    cartItems, addToCart, removeFromCart, increaseQuantity,
    decreaseQuantity, clearCart, replaceCart, updateDiscount, getSaleKey, completeSale, closeIfSold, soldElsewhere
  }), [cartItems, addToCart, removeFromCart, increaseQuantity, decreaseQuantity, clearCart, replaceCart, updateDiscount, getSaleKey, completeSale, closeIfSold, soldElsewhere]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};
export const useCart = () => useContext(CartContext);