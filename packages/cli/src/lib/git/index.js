import { simpleGit } from 'simple-git'

/**
 * SimpleGit configuration
 * @see https://github.com/steveukx/git-js#configuration
 */
const options = {
  baseDir: process.cwd(),
  binary: 'git',
  maxConcurrentProcesses: 6,
  trimmed: false,
}

/**
 * Configured SimpleGit instance
 * @see https://github.com/steveukx/git-js#api
 *
 * @type  {SimpleGit}
 */
const git = simpleGit(options)
  .outputHandler((_command, stdout, stderr) => {
    stdout.pipe(process.stdout);
    stderr.pipe(process.stderr);
  })

export default git
