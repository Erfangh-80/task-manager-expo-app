import argon2 from "argon2";

export interface PasswordService {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  needsRehash(hash: string): boolean;
}

export const PRODUCTION_ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};

/**
 * A valid Argon2id hash for a fixed, non-secret dummy password. It is used to
 * spend comparable time when an email does not exist, so login failures do not
 * disclose account existence through timing.
 */
export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$jIBaczEwuQK9vWFKMuQgUQ$EYwhmV+DSQcMSBvF1a5G+wMeNl+ze4+4Wu3injh2wc4";

export function createPasswordService(
  options: argon2.Options = PRODUCTION_ARGON2_OPTIONS,
): PasswordService {
  return {
    hash: (password) => argon2.hash(password, options),
    verify: async (hash, password) => {
      try {
        return await argon2.verify(hash, password);
      } catch {
        return false;
      }
    },
    needsRehash: (hash) => argon2.needsRehash(hash, options),
  };
}
