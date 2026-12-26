import {createHash,randomBytes} from 'node:crypto';

const CODE_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN=/^[A-HJ-NP-Z2-9]{10}$/;

export function generateInvitationCode(){
 const raw=Array.from(randomBytes(10),byte=>CODE_ALPHABET[byte&31]).join('');
 return raw.slice(0,5)+'-'+raw.slice(5);
}

export function normalizeInvitationCode(value){
 if(typeof value!=='string')throw Error('Enter a valid invitation code.');
 const code=value.replace(/[\s-]/g,'').toUpperCase();
 if(!CODE_PATTERN.test(code))throw Error('Enter a valid invitation code.');
 return code;
}

export function hashInvitationCode(value){
 return createHash('sha256').update(normalizeInvitationCode(value)).digest('hex');
}
