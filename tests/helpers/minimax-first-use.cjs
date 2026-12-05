// Explicit first-use admission for synthetic MiniMax session/pricing fixtures.
module.exports = async ({page,expect,locale='en',beforeGrant}) => {
  const grants=[];
  await page.route('**/api/account/minimax-consent',async route=>{
    const method=route.request().method();expect(['GET','POST']).toContain(method);
    if(method==='POST'){
      const body=route.request().postDataJSON();
      expect(body).toEqual({confirmed:true,source:'first_use',locale,displayedTextVersion:'minimax-consent-v3-2026-11-16'});
      grants.push(body);
    }
    await route.fulfill({json:{ok:true,consent:{granted:grants.length>0,
      grantedAt:grants.length?'2026-11-16T10:00:00.000Z':null,
      textVersion:grants.length?'minimax-consent-v3-2026-11-16':null}}});
  });
  return async()=>{
    const dialog=page.locator('[data-minimax-consent-dialog]');
    await expect(dialog).toBeVisible();expect(grants).toEqual([]);beforeGrant();
    await dialog.getByRole('button',{name:locale==='de'?'Einwilligen':'Consent',exact:true}).click();
    await expect(dialog).toHaveCount(0);expect(grants).toHaveLength(1);
  };
};
