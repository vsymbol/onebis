import { Entry } from '@napi-rs/keyring'

const KEYRING_SERVICE = 'onebis'

/** 第三方凭据统一存入当前系统用户的钥匙串，不落本地明文配置。 */
export function keyringCall<T>(account: string, run: (entry: Entry) => T, unavailable: string): T {
  try {
    return run(new Entry(KEYRING_SERVICE, account))
  } catch (error) {
    throw new Error(unavailable, { cause: error })
  }
}
