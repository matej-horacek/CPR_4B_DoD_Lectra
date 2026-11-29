import { Node } from "@/models/Node"

export class NodeGroup <B, C>{
    parent? : NodeGroup <B, C>
    children : (Node<C> | NodeGroup <B, C>)[]
    base? : B
    
    // constructor (base: B, parent?: NodeGroup <B, C>, children? : Node<null, C>[])

    constructor (base?: B, parent?: NodeGroup <B, C>, children : (Node<C> | NodeGroup <B, C>)[] = []) {
        this.children = {...children};
        this.parent = parent;
        this.base = base;
    }

    
    addChildren(children : (Node<C> | NodeGroup <B, C>)[]){
        // this.children = [...this.children, ...children]
        children.forEach(c=>this.children.push(c))
    }

    addChild(child: Node<C> | NodeGroup <B, C>){
        this.children.push(child);
    }

    removeChild(child: Node<C> | NodeGroup <B, C>, recursive: boolean){


        const tmp = this.children.filter(x=>x==child)

        if(tmp.length != this.children.length)
        {
            this.children = tmp;
            return;
        }

        if(recursive){
            for(const group of this.children){
                if(group instanceof NodeGroup){
                    group.removeChild(child, true)
                }
            }
        }
        
    }
}