export const buildRemoteShellInput = (remoteCommand) => `{\n${remoteCommand}\n} </dev/null\n`;

export const buildRemoteShellCommand = ({ sshKey, sshUser, sshHost, remoteCommand }) => ({
  command: "ssh",
  commandArgs: ["-i", sshKey, `${sshUser}@${sshHost}`, "bash -s --"],
  // Bash parses the whole group before commands run with EOF instead of the script stream.
  input: buildRemoteShellInput(remoteCommand),
});
