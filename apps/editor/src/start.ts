import { clerkMiddleware } from '@clerk/tanstack-react-start/server'
import { createMiddleware, createStart } from '@tanstack/react-start'

const securityHeadersMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next()
  result.response.headers.set('X-Content-Type-Options', 'nosniff')
  result.response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  result.response.headers.set('X-Frame-Options', 'DENY')
  result.response.headers.set('Content-Security-Policy', "frame-ancestors 'none'")
  return result
})

export const startInstance = createStart(() => {
  return {
    requestMiddleware: [securityHeadersMiddleware, clerkMiddleware()],
  }
})