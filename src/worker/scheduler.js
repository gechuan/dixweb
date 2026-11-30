const GITHUB_API_VERSION = '2022-11-28';

export default {
  async fetch() {
    return new Response('Not found', { status: 404 });
  },

  async scheduled(controller, env) {
    const repository = env.GITHUB_REPOSITORY ?? 'gechuan/dixweb';
    const workflowFile = env.GITHUB_WORKFLOW_FILE ?? 'daily-update.yml';
    const token = env.GITHUB_DISPATCH_TOKEN;

    if (!token) {
      throw new Error('GITHUB_DISPATCH_TOKEN is not configured');
    }

    const url = `https://api.github.com/repos/${repository}/actions/workflows/${workflowFile}/dispatches`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
        'User-Agent': 'dixweb-cloudflare-scheduler',
      },
      body: JSON.stringify({ ref: 'main' }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`GitHub workflow dispatch failed: HTTP ${response.status}: ${body.slice(0, 500)}`);
    }

    console.log(`Triggered ${repository}@main workflow ${workflowFile} at ${controller.cron}`);
  },
};
