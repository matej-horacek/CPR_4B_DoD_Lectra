import RecordingStatus from '@/enum/RecordingStatus';
import * as SQLite from 'expo-sqlite';
import { Group } from '../Group';
import { Transcription } from '../Transcription';
import { Recording } from '../Recording';
import { NodeGroup } from '../NodeGroup';
import { Node } from '@/models/Node'
import { CapturePair } from '../CapturePair';
import { CapturePairsView } from './CapturePairsView';
import { PairGroupsView } from './PairGroupsView';
import { ThemeProvider } from 'expo-router';
import { UncategorizedRecordingsView } from './UncategorizedRecordingsView';


export class Database{


    static DB : Database; 
    private db : SQLite.SQLiteDatabase;

    
    constructor (db: SQLite.SQLiteDatabase) {
        this.db = db;
        Database.DB = this;
    }

    async initialize(){
        await this.db.createSessionAsync('lectra.db');
        await this.db.execAsync(`
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS groups (
                id INTEGER PRIMARY KEY,
                group_name TEXT,
                hex_color TEXT,
                parent_id INTEGER,
                FOREIGN KEY (parent_id) REFERENCES groups(id)
                    ON DELETE CASCADE
                    ON UPDATE CASCADE
            );

            CREATE TABLE IF NOT EXISTS recordings (
                id INTEGER PRIMARY KEY,
                recording_name TEXT,
                file_path TEXT,
                status TEXT,
                length INTEGER,
                group_id INTEGER,
                categorized INTEGER,
                CONSTRAINT c_status CHECK (status IN ('Error', 'NotProcessed', 'Processing', 'Ready', 'Unknown')),
                FOREIGN KEY (group_id) REFERENCES groups(id)
                    ON DELETE CASCADE
                    ON UPDATE CASCADE
            );

            CREATE TABLE IF NOT EXISTS transcriptions (
                id INTEGER PRIMARY KEY,
                transcription_name TEXT,
                file_path TEXT,
                recording_id INTEGER,
                FOREIGN KEY (recording_id) REFERENCES recordings(id)
                    ON DELETE CASCADE
                    ON UPDATE CASCADE
            );
        `);
    }

    lifeCheck() {
        
        try{
            this.db.createSessionSync('lectra.db');
            const res = this.db.getFirstSync(`SELECT COUNT(*) FROM groups`)
            console.log("Success", JSON.stringify(res))
        }catch(e){
            console.log("The app failed the lifecheck")
            throw e
        }
        // this.db.closeSync()
    }

    async getUncategorized() : Promise<Recording[]>{
        const uncategorizedRecordings = await this.db.getAllAsync<UncategorizedRecordingsView>(`
            SELECT
                r.id as "recordingId",
                r.recording_name as "recordingName", 
                r.file_path as "recordingPath", 
                r.status as "recordingStatus", 
                r.length as "recordingLength"
            FROM recordings r
            WHERE r.categorized = 0
        `)

        const recordings = []
        for(const recording of uncategorizedRecordings){
            recordings.push(new Recording(recording.recordingLength, recording.recordingName, recording.recordingStatus, false, recording.recordingPath))
        }

        return recordings
    }

    async getTree() {
        const capturePairs = await this.db.getAllAsync<CapturePairsView>(`
            SELECT
                r.id as "recordingId",
                r.recording_name as "recordingName", 
                r.file_path as "recordingPath", 
                r.status as "recordingStatus", 
                r.length as "recordingLength",
                r.group_id as "groupId"
                
                t.id as "transcriptionId",
                t.transcription_name as "transcriptionName", 
                t.file_path as "transcriptionPath"
            FROM recordings r
            LEFT JOIN transcriptions t
            ON (r.id = t.recording_id)
            WHERE r.categorized = 1
            GROUP BY r.id
            ORDER BY r.group_id;
        `)
        let groups = await this.db.getAllAsync<PairGroupsView>(`
            SELECT 
                id as "groupId",
                group_name as "groupName", 
                hex_color as "groupColor",
                parent_id as "parentId"
            FROM groups
            ORDER BY "groupId";
        `)

        
        const rootNode = new NodeGroup<Group, Group | CapturePair>()

        const nodes : {[key:number] : (NodeGroup<Group, Group | CapturePair> | Node<CapturePair>)[]} = []


        for(const groupResult of groups){
            const group = new Group(groupResult.groupId, groupResult.groupName, groupResult.groupColor)

            if(groupResult.parentId != null){
                const parent = (nodes[groupResult.parentId] ??= []);
                parent.push(new NodeGroup<Group, Group | CapturePair>(group))
            }else{
                rootNode.addChild(new NodeGroup<Group, Group | CapturePair>(group, rootNode))
            }
        }

        for(const capturePair of capturePairs){

            let status = RecordingStatus.Unknown
            if(Object.values(RecordingStatus).map(x=>x.toString()).includes(capturePair.recordingStatus)){
                status = ((capturePair.recordingStatus as unknown) as RecordingStatus)
            }

            const transcription = new Transcription(capturePair.transcriptionId, capturePair.transcriptionName, capturePair.transcriptionPath, capturePair.recordingId)
            const recording = new Recording(capturePair.recordingLength, capturePair.recordingName, status, true, capturePair.recordingPath)
            const pair : CapturePair = {recording: recording, transcription: transcription}


            if(capturePair.groupId != null){
                const parent = (nodes[capturePair.groupId] ??= []);
                parent.push(new Node<CapturePair>(pair))
            }else{
                rootNode.addChild(new Node<CapturePair>(pair))
            }
            
        }

        const discovered = rootNode.children.filter(x=> x instanceof NodeGroup)
        let group;
        while(group = discovered.pop()){
            if(group.base?.id != null){
                if(nodes[group.base.id] != null && nodes[group.base.id].length != 0){
                    group.addChildren(nodes[group.base.id])
                    discovered.push(...nodes[group.base.id].filter(x=> x instanceof NodeGroup))
                }
            }
            else{
                throw new Error("Something went wrong with the tree building process")
            }
        }
        
        return rootNode;
        
    }

    async dbFetchAsync<T>(query : string, params? : SQLite.SQLiteBindParams) : Promise<T[]>{
        let res;
        if(params == null){
            res = this.db.getAllAsync<T>(query);
        }else{
            res = this.db.getAllAsync<T>(query, params);
        }

        if(res == null){
            throw new Error("No results were found")
        }

        return res
    }


    async hasRecording(recordingName : string, groupId : number | null) : Promise<boolean>
    async hasRecording(recording : Recording, group : Group | null) : Promise<boolean>
    async hasRecording(_1 : string | Recording, _2 : number | Group | null) : Promise<boolean>{
        let recordingName = _1 instanceof Recording ? _1.recordingName : _1;
        let groupId = _2 instanceof Group ? _2.id : _2;
        
        const res = await this.dbFetchAsync(`
            SELECT COUNT(*) as "count" 
            FROM recordings 
            WHERE recording_name = ?1 AND group_id ${groupId == null ? "IS NULL" : `= ?2` }
        `, [recordingName, groupId])

        
        console.log(JSON.stringify(res))

        if(res.length > 1){
            throw new Error ("Unexpected DB answer for fetch query: Db should have had returned one row, instead returned multiple")
        }

        

        return (res[0] as {count: number}).count > 0
    }

    async hasGroup(group : Group, groupParent : Group) : Promise<boolean>
    async hasGroup(groupName : string, groupParentId : number) : Promise<boolean>
    async hasGroup(_1 : string | Group, _2 : number | Group) : Promise<boolean>{
        let groupName = _1 instanceof Group ? _1.name : _1;
        let groupId = _2 instanceof Group ? _2.id : _2;
        
        const res = await this.dbFetchAsync<{count: number}>(`
            SELECT COUNT(*) as "count" 
            FROM groups 
            WHERE group_name = ?1 AND parent_id ${groupId == null ? "IS NULL" : `= ?2` }
        `, [groupName, groupId])


        console.log(JSON.stringify(res))

        if(res.length > 1){
            throw new Error ("Unexpected DB answer for fetch query: Db should have had returned one row, instead returned multiple")
        }
        
        return res[0].count > 0
    }
    

    async createRecording(recording : Recording, group : Group | null) : Promise<void>
    async createRecording(recordingName : string, groupId : number | null, status: RecordingStatus, filePath : string, length: number, categorized: boolean) : Promise<void>
    async createRecording(_1 : string | Recording, _2 : number | Group | null, _3?: RecordingStatus, _4?: string, _5? : number, _6?: boolean) : Promise<void> {
        
        
        let filePath = _1 instanceof Recording ? _1.filePath : _4
        let recordingName = _1 instanceof Recording ? _1.recordingName : _1
        let status = _1 instanceof Recording ? _1.status : _3
        let length = _1 instanceof Recording ? _1.length : _5
        let groupId = _2 instanceof Group ? _2.id : _2
        let categorized = _1 instanceof Recording ? _1.categorized : _6
        

        if(await this.hasRecording(recordingName, groupId)){
            throw new Error("Recording with same name already exists in the group")
        }



        const q = await this.db.prepareAsync(`
            INSERT INTO recordings (recording_name, file_path, status, length, group_id, categorized)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        `);

        // try {
        await q.executeAsync([
            recordingName,
            filePath ?? null,
            (status ?? RecordingStatus.Unknown).toString(),
            length ?? null,
            groupId ?? null,
            categorized ? 1 : 0,
        ]);
            // return res;
        // } finally {
        await q.finalizeAsync();
        // }
        
    }

    async createRecordingGroup(recordingGroup : Group, parentGroup : Group): Promise<void>;
    async createRecordingGroup(recordingGroup : Group, parentGroupId : number): Promise<void>;
    async createRecordingGroup(name: string, parentGroupId : number, color: string): Promise<void>;

    async createRecordingGroup(_1 : string | Group, _2: number | Group, _3? : string): Promise<void>{
        
        let name = _1 instanceof Group ? _1.name : _1
        let color = _1 instanceof Group ? _1.color : _3
        let parentId = _2 instanceof Group ? _2.id : _2


        const q = await this.db.prepareAsync(`
            INSERT INTO groups (group_name, hex_color, parent_id) 
            VALUES (?1, ?2, ?3)
        `)

        await q.executeAsync(name, color??"NULL", parentId)
    }
}
