/** Domain error carrying an HTTP status. Kept free of Next.js imports so services can run in scripts and tests. */
export class FintechError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string = 'error',
  ) {
    super(message)
    this.name = 'FintechError'
  }
}
