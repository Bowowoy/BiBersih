declare module 'onnxruntime-web' {
  interface OrtRuntime {
    env: {
      logLevel?: 'verbose' | 'info' | 'warning' | 'error' | 'fatal';
    };
    InferenceSession: {
      create: (...args: unknown[]) => Promise<unknown>;
    };
  }
  const ort: OrtRuntime;
  export default ort;
}

declare module 'onnxruntime-web/webgpu' {
  interface OrtRuntime {
    env: {
      logLevel?: 'verbose' | 'info' | 'warning' | 'error' | 'fatal';
    };
    InferenceSession: {
      create: (...args: unknown[]) => Promise<unknown>;
    };
  }
  const ort: OrtRuntime;
  export default ort;
}
