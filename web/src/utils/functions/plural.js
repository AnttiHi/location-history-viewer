export const plural = (count, one, many) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
