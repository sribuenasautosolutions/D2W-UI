/** "1 store", "2 stores". Pass `many` when the plural is not one + "s". */
export const count = (n, one, many = `${one}s`) => `${n} ${Number(n) === 1 ? one : many}`;
