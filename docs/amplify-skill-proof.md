# Proof: the AWS Amplify skill was installed and used to build Torque Arena

The AWS Amplify skill from the [AWS Agent Toolkit](https://github.com/aws/agent-toolkit-for-aws) was installed with `aws login`
and used by two coding agents while building and deploying this game on 26 December 2026, after the competition opened on 7 December.
The lists below are taken from the agents' own session logs. Times are UTC. Only the skill calls and `aws amplifygen3` commands are kept.

## Claude Code

| Time | What happened |
| --- | --- |
| 05:24:58 | The agent loaded the `aws-amplify` skill (a `Skill` tool call) |
| 05:26:23 | `aws amplifygen3 create --name torque-arena` |
| 05:26:23 | `aws amplifygen3 deploy --prebuilt` to a preview environment |
| 05:27:27 | `aws amplifygen3 deployment list --env preview` and `aws amplifygen3 app get` |
| 05:27:35 | `aws amplifygen3 deploy --prebuilt ... --cli-read-timeout 240 --cli-connect-timeout 30` |
| 05:45:01 | `aws amplifygen3 deploy --prebuilt ... -e production` |
| 06:30:22 | `aws amplifygen3 deployment list -e production` |

## Codex

The agent opened the skill's `SKILL.md` at 05:56:21, then ran these commands (first time, and how many times):

| First time | Command | Times |
| --- | --- | --- |
| 05:57:27 | `aws amplifygen3 app list` | 5 |
| 06:09:38 | `aws amplifygen3 app get` | 3 |
| 06:12:54 | `aws amplifygen3 deploy` | 10 |
| 06:13:49 | `aws amplifygen3 deployment list` | 2 |
| 06:56:30 | `aws amplifygen3 local backend` | 1 |
| 06:57:08 | `aws amplifygen3 local migration` | 1 |
| 07:08:31 | `aws amplifygen3 backend info` | 1 |
| 07:17:45 | `aws amplifygen3 backend user` | 1 |
| 07:20:12 | `aws amplifygen3 db lint` | 2 |

The migration in [`migrations/`](../migrations) and the `backend` block in [`amplify.jsonc`](../amplify.jsonc) came from that work.
The app is live at <https://torque-arena.amplify.app>.
