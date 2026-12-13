import { BaseModel } from '@pollium/readable/database/models';
import { Column, Entity, Index } from 'typeorm';

@Entity()
export default class SavedServer extends BaseModel{
    @Index({ unique: true })
    @Column()
    address!: string;

    @Column({ default: false })
    favorite!: boolean;

    @Column({ type: 'datetime', nullable: true })
    joinedAt!: Date | null;

    @Column({ type: 'varchar', nullable: true })
    acceptedMods!: string | null;
}
