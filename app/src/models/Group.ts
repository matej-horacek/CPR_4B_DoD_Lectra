export class Group {
    id : number;
    name : string;
    color : string;
    // parentId? : number;

    constructor(
        id : number,
        name : string,
        color : string,
        // parentId? : number
    ){
        this.id = id;
        this.name = name;
        this.color = color;
        // this.parentId = parentId;
    }
}