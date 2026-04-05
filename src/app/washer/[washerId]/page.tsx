import { drivers } from '@/lib/data';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import WashCompletionForm from '@/app/washer/components/wash-completion-form';

export default function WasherPage({ params }: { params: { washerId: string }}) {
    const washer = drivers.find(d => d.id === params.washerId && d.collaboratorType === 'LAVADOR');

    if (!washer) {
        return <div className="p-4 text-center">Perfil de lavador no encontrado.</div>
    }

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary">
                    <AvatarImage src={washer.profilePictureUrl} alt={washer.name} />
                    <AvatarFallback>{washer.name.substring(0,2)}</AvatarFallback>
                </Avatar>
                <div>
                    <p className="text-muted-foreground">Bienvenido,</p>
                    <h1 className="text-2xl font-bold">{washer.name}</h1>
                    <p className="text-sm font-semibold text-primary">ROL: LAVADOR</p>
                </div>
            </header>

            <section>
                <WashCompletionForm washerId={washer.id} />
            </section>
        </main>
    );
}
