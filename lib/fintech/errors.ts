/** Domain error carrying the HTTP status and machine code returned by API routes. */
export class FintechError extends Error {
  status: number
  code: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'FintechError'
    this.status = status
    this.code = code ?? (status === 401 ? 'unauthenticated' : 'fintech_error')
  }
}
