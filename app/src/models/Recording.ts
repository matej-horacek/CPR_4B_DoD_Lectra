export class Recording {
  id?: number;
  filePath?: string;
  recordingName: string;
  length: number;
  created: Date;

  constructor(
    length: number,
    recordingName: string,
    created: Date,
    filePath?: string,
  ) {
    this.filePath = filePath;
    this.length = length;
    this.recordingName = recordingName;
    this.created = created;
  }
}
