// Reproduz os dois cookies da API. O marcador público não serve como credencial.
export async function webSession(context, url) {
  const options = {url:url.replace(/^http:/,'https:')+'/', secure:true, sameSite:'Lax'};
  await context.addCookies([
    {...options,name:'__Host-lms_session',value:'private.fixture',httpOnly:true},
    {...options,name:'__Host-lms_sid',value:'fake.test'},
  ]);
}
