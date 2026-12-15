/** Sends bytes to a terminal's shell; set while its socket is open. */
export type TerminalSender = (data: string) => void;
