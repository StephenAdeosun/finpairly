import test from 'node:test';
import assert from 'node:assert/strict';
import {generateInvitationCode,normalizeInvitationCode,hashInvitationCode} from '../src/invitation-codes.js';

test('invitation codes are copyable, normalized, and stored as one-way hashes',()=>{
 const code=generateInvitationCode();
 assert.match(code,/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
 assert.equal(normalizeInvitationCode(code.toLowerCase()),code.replace('-',''));
 assert.equal(hashInvitationCode(code),hashInvitationCode(code.replace('-','').toLowerCase()));
 assert.notEqual(hashInvitationCode(code),code);
 assert.throws(()=>hashInvitationCode('not-a-valid-code'));
});
