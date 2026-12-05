// Synthetic first-use fixture for the existing Sound Lab lifecycle case.
module.exports = async ({page,expect,musicRequests}) => {
    const consentGrants = [];
    await page.route('**/api/account/minimax-consent', async route => {
      const method = route.request().method();
      expect(['GET', 'POST']).toContain(method);
      if (method === 'POST') consentGrants.push(route.request().postDataJSON());
      await route.fulfill({json:{ok:true,consent:{granted:consentGrants.length > 0,
        grantedAt:consentGrants.length ? '2026-11-16T10:00:00.000Z' : null,
        textVersion:consentGrants.length ? 'minimax-consent-v3-2026-11-16' : null}}});
    });
  return async () => {
    await page.locator('#soundMusicGenerate').click();
    const consentDialog = page.locator('[data-minimax-consent-dialog]');
    await expect(consentDialog).toBeVisible();
    expect(musicRequests).toEqual([]);
    expect(consentGrants).toEqual([]);
    await consentDialog.getByRole('button', {name:'Not now',exact:true}).click();
    expect(musicRequests).toEqual([]);
    await page.locator('#soundMusicGenerate').click();
    await expect(consentDialog).toBeVisible();
    await consentDialog.getByRole('button', {name:'Consent',exact:true}).click();
    await expect(page.locator('#soundMusicPreview audio')).toBeVisible();
    expect(consentGrants).toHaveLength(1);
    expect(consentGrants[0]).toMatchObject({source:'first_use',locale:'en',displayedTextVersion:'minimax-consent-v3-2026-11-16'});
  };
};
