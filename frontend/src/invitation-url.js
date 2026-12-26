const TOKEN_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function invitationCodeFromUrl(url){
 const pathToken=url.pathname.match(/^\/invite\/([^/]+)\/?$/i)?.[1];
 const token=new URLSearchParams(url.search).get('invite')||pathToken||'';
 return TOKEN_PATTERN.test(token)?token:'';
}

export function invitationRedirectUrl(token,origin){
 if(!TOKEN_PATTERN.test(token))throw Error('Invalid invitation token.');
 const url=new URL('/',origin);
 url.searchParams.set('invite',token);
 return url.href;
}
