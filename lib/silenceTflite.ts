if (typeof window !== "undefined") {
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    if (
      typeof args[0] === "string" &&
      args[0].includes("TensorFlow Lite XNNPACK delegate")
    ) {
      return;
    }
    originalError(...args);
  };
}
export {};