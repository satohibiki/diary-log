// 本番の構成(db と app)を起動する: npm run private:up(contracts/operator-commands.md)
import { checkEnvFile, composeArgs, EnvFileError } from './env.ts';
import { defaultEnvFile, docker as runDocker, stat as statFile } from './process.ts';

export type UpDeps = {
  envFile: string;
  stat: (path: string) => { mode: number };
  docker: (args: string[], env: Record<string, string>) => Promise<number>;
  error: (message: string) => void;
};

export async function up(deps: UpDeps): Promise<number> {
  try {
    checkEnvFile(deps.envFile, deps.stat);
  } catch (error) {
    if (!(error instanceof EnvFileError)) throw error;
    deps.error(error.message);
    return 1;
  }
  const code = await deps.docker([...composeArgs('diary-prod', deps.envFile), 'up', '-d', 'db', 'app'], {
    DIARY_ENV_FILE: deps.envFile,
  });
  return code === 0 ? 0 : 1;
}

if (import.meta.main) {
  process.exitCode = await up({
    envFile: defaultEnvFile(),
    stat: statFile,
    docker: runDocker,
    error: (message) => process.stderr.write(`${message}\n`),
  });
}
