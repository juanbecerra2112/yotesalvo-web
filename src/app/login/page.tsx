'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { useAuth, useUser } from '@/firebase';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from 'lucide-react';

// UIDS MAESTROS DE FLOTAS (TABLETS)
const masterFlotasTaxi = ["MkjVXgR7ohcTjT6GH38olOgzyhO2", "zbf0PtJmKohdewK75qqn31FghSx1"];

function LoginContent() {
    const auth = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Si el usuario ya está autenticado, manejar la redirección prioritaria
    useEffect(() => {
        if (!isUserLoading && user) {
            // REGLA CRÍTICA: Cuentas maestras de flota siempre van a /taxi, ignorando redirect
            if (masterFlotasTaxi.includes(user.uid)) {
                router.replace('/taxi');
                return;
            }

            const redirectUrl = searchParams.get('redirect') || '/';
            router.replace(redirectUrl);
        }
    }, [user, isUserLoading, router, searchParams]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError(null);

        try {
            await signInWithEmailAndPassword(auth, email, password);
            // La redirección se maneja en el useEffect arriba para mayor seguridad
        } catch (err: any) {
            setError('Credenciales inválidas. Por favor, inténtalo de nuevo.');
            toast({
                variant: 'destructive',
                title: 'Error de inicio de sesión',
                description: 'Las credenciales proporcionadas son incorrectas.',
            });
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    if (isUserLoading || user) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <main className="flex items-center justify-center min-h-screen p-4">
            <Card className="w-full max-w-sm">
                <CardHeader className="text-center">
                    <div className="flex justify-center items-center mb-4">
                        <Image
                            src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                            alt="YOTESALVO.CL Logo"
                            width={200}
                            height={53}
                            priority
                        />
                    </div>
                    <CardTitle className="text-2xl">Iniciar Sesión</CardTitle>
                    <CardDescription>
                        Accede a tu panel de gestion de servicios
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleLogin} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="email">Correo Electrónico</Label>
                            <Input
                                id="email"
                                type="email"
                                placeholder="colaborador@yotesalvo.cl"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                className="lowercase"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="password">Contraseña</Label>
                            <Input
                                id="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                            />
                        </div>
                        {error && (
                            <p className="text-sm font-medium text-destructive">{error}</p>
                        )}
                        <Button type="submit" className="w-full" disabled={isLoading}>
                            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Iniciar Sesión
                        </Button>
                    </form>
                </CardContent>
            </Card>
        </main>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><Loader2 className="h-12 w-12 animate-spin text-primary" /></div>}>
            <LoginContent />
        </Suspense>
    );
}