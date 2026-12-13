import Tool from '@/shared/components/Tool';
import { ServerRow } from '@sixm/contracts/browse/domain';
import { browseRoutes } from '@sixm/contracts/browse/routes';
import { savedRoutes } from '@sixm/contracts/saved/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { Star } from 'lucide-react';

interface FavoriteButtonProps{
    server: ServerRow;
    shape?: 'square' | 'round';
}

const FavoriteButton = ({ server, shape = 'square' }: FavoriteButtonProps) => {
    const favorite = useMutation(savedRoutes.favorite, { invalidates: [browseRoutes.list] });

    return (
        <Tool
            icon={Star}
            hint={server.favorite ? `Remove ${server.name} from saved` : `Save ${server.name}`}
            tone={shape === 'round' ? 'outline' : 'ghost'}
            shape={shape}
            isPressed={server.favorite}
            isDisabled={favorite.loading}
            iconClass={server.favorite ? 'fill-current text-foreground' : ''}
            onPress={() => { void favorite.run({ body: { address: server.address, favorite: !server.favorite } }); }}
        />
    );
};

export default FavoriteButton;
