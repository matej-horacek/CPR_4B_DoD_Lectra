import { NodeGroup } from "./NodeGroup";

export class Node<B> {
    base? : B
    children : Node<B>[]

    constructor(base?: B, children : Node<B>[] = []){
        this.base = base;
        this.children = {...children};

    }


    addChild(child: Node<B>){
        this.children.push(child);
    }

    removeChild(child: Node<B>){
        this.children.filter(x=>x==child)
    }
    
}