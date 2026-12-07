// problem+json の type のうち、サーバーと Web が同じ意味で扱うもの

/** 認証情報(パスワード、ワンタイムパスワード、パスキー)の誤り。ログイン切れ(unauthorized)とは区別する(ADR-0017) */
export const AUTHENTICATION_FAILED_TYPE = 'authentication-failed';
