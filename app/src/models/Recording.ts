export class Recording {
  id?: number;
  filePath?: string;
  recordingName: string;
  length: number;
  categorized: boolean;
  created: Date;

  constructor(
    length: number,
    recordingName: string,
    categorized: boolean,
    created: Date,
    filePath?: string,
  ) {
    this.filePath = filePath;
    this.length = length;
    this.recordingName = recordingName;
    this.categorized = categorized;
    this.created = created;
  }
}
