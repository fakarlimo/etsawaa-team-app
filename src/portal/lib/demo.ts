// The app has no sample mode; these stubs keep the shared portal code unchanged.
export const isDemo = () => false;
export const sampleAllowed = false;
export const demoRpc = (_name: string, _args: unknown): unknown => { throw new Error('NO_DEMO'); };
