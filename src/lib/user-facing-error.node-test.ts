import assert from 'node:assert/strict';
import {
  isRefreshTokenRevoked,
  toUserFacingErrorMessage,
} from './user-facing-error';

assert.equal(toUserFacingErrorMessage('Cliente não encontrado'), 'Cliente não encontrado');
assert.equal(
  toUserFacingErrorMessage('login should not be empty'),
  'O campo login é obrigatório.',
);
assert.equal(
  toUserFacingErrorMessage('Something exploded unexpectedly', 'Falha ao processar.'),
  'Falha ao processar.',
);
assert.equal(isRefreshTokenRevoked({ code: 'REFRESH_TOKEN_REVOKED' }), true);
assert.equal(isRefreshTokenRevoked({ message: 'Refresh token revoked' }), true);

console.log('user-facing-error tests passed');
