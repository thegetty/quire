import Command from '#src/Command.js'
import fs from 'fs-extra'
import { quire } from '#src/lib/quire/index.js'

/**
 * Quire CLI `new` Command
 *
 * Running `quire new` will start a new project at the specified local path;
 * when the local path does not exist it is created,
 * when `path` exists but is not an empty directory an error is thrown.
 *
 * @class      CreateCommand
 * @extends    {Command}
 */
export default class CreateCommand extends Command {
  static definition = {
    name: 'new',
    description: 'Start a new Quire project from a template.',
    summary: 'create a new project',
    version: '1.0.0',
    args: [
      [ '[projectPath]', 'local path to the new project', '.' ],
      [ '[starter]', 'repository url or local path for a starter project' ],
    ],
    options: [
      [ '--quire-path <path>', 'local path to quire-11ty package' ],
      [ '--quire-version <version>', 'quire-11ty version to install' ],
      // [ '--eject', 'install quire-11ty into the project directory', true ],
      [ '--debug', 'debug the `quire new` command', false ],
    ],
  }

  constructor() {
    super(CreateCommand.definition)
  }

  /**
   * @param      {String}  projectPath
   * @param      {String}  starter
   * @param      {Object}  options
   * @return     {Promise}
   */
  async action(projectPath, starter, options = {}) {
    if (options.debug) {
      console.info('Command \'%s\' called with options %o', CreateCommand.name, options)
    }

    starter = starter || this.config.get('projectTemplate')
    projectPath = projectPath || process.cwd()

    const doesExist = fs.existsSync(projectPath)
    let quireVersion
    try {
      quireVersion = await quire.initStarter(starter, projectPath, options)
      await quire.installInProject(projectPath, quireVersion, options)
    } catch (error) {
      console.error(error.message)
      if(!doesExist) {
        fs.removeSync(projectPath)
      }
      return
    }
  }
}
