export const readFixtureChannel = 'prototype:read-fixture'

export interface PrototypeApi {
  readFixture(): Promise<string>
}

declare global {
  interface Window {
    novyk: PrototypeApi
  }
}
