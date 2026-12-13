import { BaseModel, JsonColumn } from '@pollium/readable/database/models';
import { HostSettings } from '@vodka-mp/contracts/hosting/domain';
import { Column, Entity } from 'typeorm';

@Entity()
export default class Profile extends BaseModel{
    @Column({ default: '' })
    name!: string;

    @Column({ type: 'varchar', nullable: true })
    vodkaDir!: string | null;

    @Column({ default: true })
    nametags!: boolean;

    @JsonColumn()
    masters!: string[];

    @JsonColumn({ nullable: true })
    hosting!: HostSettings | null;
}
